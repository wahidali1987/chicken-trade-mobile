import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { isVersionBelow, getAppVersion } from '../utils/version';
import { getConfig, setConfig, initDatabase } from '../db/database';
import {
  initLocalDb,
  clearLocalDb,
  loadAllLocal,
  localInsertFarmer,
  localUpdateFarmer,
  localInsertCustomer,
  localUpdateCustomer,
  localUpsertStaff,
  localUpdateStaff,
  localInsertOrder,
  localSaveOrder,
  getPendingCount,
  backfillMissingIds,
  pruneOrphanedWeighings,
} from '../db/localDb';
import { supabase } from '../supabase/client';
import { signUpTrader, loginWithMobile, logoutAuth, getActiveSession } from '../supabase/auth';
import { uploadDharaPhoto, uploadPaymentPhoto } from '../supabase/storage';
import { runSync } from '../offline/sync';
import { useNetStatus } from '../offline/useNetStatus';
import { translate, DEFAULT_LANGUAGE } from '../i18n/i18n';
import { logEvent } from '../utils/telemetry';
import { setTelemetryContext } from '../utils/telemetryContext';
import { shortOrderId } from '../utils/format';

const LANGUAGE_CONFIG_KEY = 'app_language';
const SESSION_CONFIG_KEY = 'cached_session';
const LAST_SYNCED_CONFIG_KEY = 'last_synced_at';
const APP_LOCK_CONFIG_KEY = 'app_lock_enabled';

const AppContext = createContext(null);

// 'cancelled' is a side-exit, not a forward step (an order never
// "progresses" to it the way it moves new→loading→...→settled) — it's
// just tacked on at the end so it shows up as one more tappable chip in
// OrderDetailScreen's flat status row and in the order-list status
// filter, without needing its own separate UI/filter plumbing.
export const STATUS_FLOW = ['new', 'loading', 'transit', 'delivered', 'settled', 'cancelled'];

function loadCachedSession() {
  const raw = getConfig(SESSION_CONFIG_KEY);
  return raw ? JSON.parse(raw) : null;
}

const DEFAULT_STAFF_VISIBILITY = {
  loadingRate: false,
  farmerPaidAmount: false,
  unloadingRate: false,
  customerPaidAmount: false,
  customerDue: false,
  shortage: false,
  profitLoss: false,
};

const DEFAULT_SUBSCRIPTION = { status: 'trial', expiresAt: null };
// key stays fixed forever once created (it's what orders store); label is
// the only thing editing changes, so renaming a bird type never breaks old
// orders that already reference its key.
const DEFAULT_BIRD_TYPES = [
  { key: 'Broiler', label: 'Broiler' },
  { key: 'Layer', label: 'Layer' },
  { key: 'Sonali', label: 'Sonali' },
  { key: 'Parent', label: 'Parent' },
];

const DEFAULT_AUTO_ADVANCE_MINUTES = 30;

// Older rows (or the first version of this feature) may have saved
// bird_types as plain strings — normalize those into {key, label} so the
// rest of the app only ever deals with one shape.
function normalizeBirdTypes(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  return raw.map((bt) =>
    typeof bt === 'string' ? { key: bt, label: bt } : { key: bt.key, label: bt.label || bt.key }
  );
}

function computeIsReadOnly(sub) {
  return sub.status === 'cancelled' || (sub.expiresAt ? new Date(sub.expiresAt) < new Date() : false);
}

function saveCachedSession(session, traderAccount, traderId, staffVisibility, subscription) {
  setConfig(
    SESSION_CONFIG_KEY,
    JSON.stringify({
      session,
      traderAccount,
      traderId,
      staffVisibility: staffVisibility ?? DEFAULT_STAFF_VISIBILITY,
      subscription: subscription ?? DEFAULT_SUBSCRIPTION,
    })
  );
}

function clearCachedSession() {
  setConfig(SESSION_CONFIG_KEY, '');
}

export function AppProvider({ children }) {
  const isOnline = useNetStatus();
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const [language, setLanguageState] = useState(() => {
    initDatabase();
    initLocalDb();
    // One-time migration so every weighing reading / expense has a stable
    // id — needed for the multi-device merge in offline/sync.js to tell
    // entries apart. No-op after the first run.
    backfillMissingIds();
    // One-time cleanup of readings left behind by an earlier (now fixed)
    // version of delete-a-group that hid them instead of deleting them —
    // see pruneOrphanedWeighings. No-op once there's nothing orphaned.
    pruneOrphanedWeighings();
    return getConfig(LANGUAGE_CONFIG_KEY) || DEFAULT_LANGUAGE;
  });

  // App-open is instant and works fully offline: state starts from
  // whatever's already cached on-device, no network wait.
  const cached = loadCachedSession();
  const initialLocal = cached ? loadAllLocal() : { farmers: [], customers: [], staff: [], orders: [] };

  const [farmers, setFarmers] = useState(initialLocal.farmers);
  const [customers, setCustomers] = useState(initialLocal.customers);
  const [staff, setStaff] = useState(initialLocal.staff);
  const [orders, setOrders] = useState(initialLocal.orders);
  const [traderAccount, setTraderAccount] = useState(cached?.traderAccount ?? null);
  const [traderId, setTraderId] = useState(cached?.traderId ?? null);
  const [session, setSession] = useState(cached?.session ?? null);
  const [pendingCount, setPendingCount] = useState(() => (cached ? getPendingCount() : 0));
  const [staffVisibility, setStaffVisibility] = useState(cached?.staffVisibility ?? DEFAULT_STAFF_VISIBILITY);
  const [subscription, setSubscription] = useState(cached?.subscription ?? DEFAULT_SUBSCRIPTION);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    const raw = getConfig(LAST_SYNCED_CONFIG_KEY);
    return raw ? Number(raw) : null;
  });
  const [syncing, setSyncing] = useState(false);
  const [forceUpdate, setForceUpdate] = useState({ required: false, message: null, updateUrl: null });
  const [supportContact, setSupportContact] = useState({ whatsapp: null, phone: null });
  // Backend-controlled so a new bird type can be added/removed with a
  // SQL update to app_settings.bird_types — no app release needed. This
  // default is only the fallback until that first fetch lands (or for
  // offline-first cold starts before it ever has).
  const [birdTypes, setBirdTypes] = useState(DEFAULT_BIRD_TYPES);
  // How long an order sits idle on a finished stage (all lines weighed,
  // no new reading) before status auto-advances — trader-configurable
  // (Settings tab) since 30 min won't fit every trader's actual pace.
  const [autoAdvanceMinutes, setAutoAdvanceMinutes] = useState(DEFAULT_AUTO_ADVANCE_MINUTES);
  // Shown once per login, not persisted — logging out (or a fresh
  // expiry next trial cycle) brings the interstitial back.
  const [subscriptionWarningSeen, setSubscriptionWarningSeen] = useState(false);
  // The cached subscription used for the very first paint can be stale
  // (expiresAt from days ago, since renewed on the backend) — without
  // this, a cold start would flash the full-screen expired interstitial
  // immediately, then yank it away a moment later once fetchStaffVisibility
  // confirms the real value. Gate just that screen on having a confirmed
  // reading; offline, there's nothing to confirm against so trust the cache.
  const [subscriptionChecked, setSubscriptionChecked] = useState(false);

  // App-lock: re-uses the PHONE's own fingerprint/face/PIN (expo-local-
  // authentication) instead of asking for the trader's password again —
  // works fully offline (no Supabase round-trip) and the app never
  // touches or stores the actual password/biometric data itself, the OS
  // does. `locked` starts true on a cold start when the setting is on and
  // a session is already cached, so the very first frame is the lock
  // screen, not a flash of real data.
  const [appLockEnabled, setAppLockEnabledState] = useState(() => getConfig(APP_LOCK_CONFIG_KEY) === '1');
  const [appLockAvailable, setAppLockAvailable] = useState(false);
  const [locked, setLocked] = useState(() => getConfig(APP_LOCK_CONFIG_KEY) === '1' && !!cached?.session);

  useEffect(() => {
    LocalAuthentication.hasHardwareAsync()
      .then((hasHardware) => (hasHardware ? LocalAuthentication.isEnrolledAsync() : false))
      .then((enrolled) => setAppLockAvailable(!!enrolled))
      .catch(() => setAppLockAvailable(false));
  }, []);

  const setAppLockEnabled = useCallback((enabled) => {
    setConfig(APP_LOCK_CONFIG_KEY, enabled ? '1' : '0');
    setAppLockEnabledState(enabled);
    if (!enabled) setLocked(false);
  }, []);

  const unlock = useCallback(() => setLocked(false), []);

  // Re-lock whenever the app comes back from the background (not just on
  // a full cold start) — matches how a banking/WhatsApp-style app lock
  // behaves: switch away and back, and it's locked again.
  useEffect(() => {
    let wasBackground = false;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        wasBackground = true;
      } else if (next === 'active' && wasBackground) {
        wasBackground = false;
        if (appLockEnabled && sessionRef.current) setLocked(true);
      }
    });
    return () => sub.remove();
  }, [appLockEnabled]);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const traderAccountRef = useRef(traderAccount);
  traderAccountRef.current = traderAccount;
  const subscriptionRef = useRef(subscription);
  subscriptionRef.current = subscription;

  const isReadOnly = computeIsReadOnly(subscription);

  // Offline, fetchStaffVisibility will never run to confirm anything —
  // trust the cache immediately instead of blocking the gate forever.
  useEffect(() => {
    if (!isOnline) setSubscriptionChecked(true);
  }, [isOnline]);

  // A staff account can be marked role "Trader" by the trader themselves
  // (Manage Staff) to hand over full access — every trader-only screen
  // and the root navigator itself check this instead of raw session.role
  // so that handover actually works, not just a cosmetic job-title.
  const isTrader =
    session?.role === 'trader' ||
    (session?.role === 'staff' && staff.find((s) => s.id === session.staffId)?.role === 'Trader');

  // Keeps the crash handler / ErrorBoundary (which can't use this
  // context directly) reporting whoever is actually logged in.
  useEffect(() => {
    setTelemetryContext({ traderId, actorRole: session?.role || null });
  }, [traderId, session]);

  // DAU/MAU signal: a returning logged-in user's cold start never fires
  // 'login' again (the session is cached, offline-first) — without this,
  // usage would look like a one-time spike on signup day and nothing
  // after. Reads the *initial* cached session (already resolved
  // synchronously at state-init above), so it only fires once per app
  // open and doesn't double-count a fresh login on this same launch.
  useEffect(() => {
    if (cached?.session) {
      logEvent('app_opened', { traderId: cached.traderId, actorRole: cached.session.role });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLanguage = useCallback((lang) => {
    setConfig(LANGUAGE_CONFIG_KEY, lang);
    setLanguageState(lang);
  }, []);

  const t = useCallback((key) => translate(language, key), [language]);

  const reloadFromLocal = useCallback(() => {
    const fresh = loadAllLocal();
    setFarmers(fresh.farmers);
    setCustomers(fresh.customers);
    setStaff(fresh.staff);
    setOrders(fresh.orders);
    setPendingCount(getPendingCount());
  }, []);

  const markSynced = useCallback(() => {
    const now = Date.now();
    setConfig(LAST_SYNCED_CONFIG_KEY, String(now));
    setLastSyncedAt(now);
  }, []);

  // Trader-controlled per-field toggles for what staff are allowed to
  // see (Settings tab), plus the trader's subscription state — both
  // live on the traders row, both fetched together since anything that
  // needs one (a fresh login, coming back online) needs the other too.
  const fetchStaffVisibility = useCallback(async (id) => {
    if (!id) return null;
    const { data } = await supabase
      .from('traders')
      .select('staff_visibility, subscription_status, subscription_expires_at, bird_types, auto_advance_minutes')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const next = { ...DEFAULT_STAFF_VISIBILITY, ...(data.staff_visibility || {}) };
    const nextSubscription = { status: data.subscription_status, expiresAt: data.subscription_expires_at };
    const wasReadOnly = computeIsReadOnly(subscriptionRef.current);
    const isNowReadOnly = computeIsReadOnly(nextSubscription);
    if (wasReadOnly && !isNowReadOnly) {
      logEvent('subscription_reactivated', { traderId: id, actorRole: sessionRef.current?.role });
    }
    setStaffVisibility(next);
    setSubscription(nextSubscription);
    setSubscriptionChecked(true);
    subscriptionRef.current = nextSubscription;
    // Each trader's own list of bird types they deal in — scoped to their
    // traders row (not global app_settings) since one trader's business
    // might only be Broiler/Layer while another also does Desi/Parent.
    const normalizedBirdTypes = normalizeBirdTypes(data.bird_types);
    if (normalizedBirdTypes) {
      setBirdTypes(normalizedBirdTypes);
    }
    if (data.auto_advance_minutes != null) {
      setAutoAdvanceMinutes(Number(data.auto_advance_minutes));
    }
    saveCachedSession(sessionRef.current, traderAccountRef.current, id, next, nextSubscription);
    return next;
  }, []);

  // Best-effort background sync — never blocks the UI, never throws
  // into the caller. Skipped outright when offline.
  const backgroundSync = useCallback(
    async (id) => {
      if (!isOnlineRef.current || !id) return;
      try {
        await runSync(id);
        reloadFromLocal();
        await fetchStaffVisibility(id);
        markSynced();
      } catch {
        // Stays queued locally; the next successful sync will retry it.
      }
    },
    [reloadFromLocal, markSynced, fetchStaffVisibility]
  );

  // Whenever we come back online with an active session, push whatever
  // queued up while offline and pull the latest.
  useEffect(() => {
    if (isOnline && session && traderId) {
      backgroundSync(traderId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  // Force-update gate: runs regardless of login state (even on the auth
  // screen), only when online (an offline device can't verify anything,
  // and blocking it would defeat the whole offline-first point). Bump
  // app_settings.min_supported_version in Supabase to force everyone
  // onto a new build.
  useEffect(() => {
    if (!isOnline) return;
    (async () => {
      try {
        const { data } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
        if (!data) return;
        setSupportContact({ whatsapp: data.support_whatsapp || null, phone: data.support_phone || null });
        const currentVersion = getAppVersion();
        if (currentVersion && isVersionBelow(currentVersion, data.min_supported_version)) {
          setForceUpdate({ required: true, message: data.update_message || null, updateUrl: data.update_url || null });
        } else {
          setForceUpdate({ required: false, message: null, updateUrl: null });
        }
      } catch {
        // Can't verify — fail open rather than locking everyone out over
        // a transient network/query error.
      }
    })();
  }, [isOnline]);

  // Re-validate the Supabase auth session in the background on cold
  // start (only matters when online — an expired/revoked session is
  // irrelevant while offline, cached data still works either way).
  useEffect(() => {
    (async () => {
      const activeSession = await getActiveSession();
      if (!activeSession) {
        if (cached) {
          // Was logged in before, but the token's gone (e.g. signed out
          // elsewhere) and we're online enough to know that for sure.
          if (isOnlineRef.current) {
            clearCachedSession();
            setSession(null);
          }
        }
        return;
      }
      const userId = activeSession.user.id;
      if (!cached) {
        // Session exists on the device (e.g. reinstalled app data
        // partially) but we have no local cache yet — resolve role and
        // pull fresh.
        const { data: trader } = await supabase.from('traders').select('*').eq('id', userId).maybeSingle();
        if (trader) {
          setTraderAccount({ name: trader.name, mobile: trader.mobile });
          setTraderId(trader.id);
          setSession({ role: 'trader' });
          saveCachedSession({ role: 'trader' }, { name: trader.name, mobile: trader.mobile }, trader.id);
          await backgroundSync(trader.id);
          return;
        }
        const { data: staffRow } = await supabase.from('staff').select('*').eq('id', userId).maybeSingle();
        if (staffRow) {
          setTraderId(staffRow.trader_id);
          setSession({ role: 'staff', staffId: staffRow.id });
          saveCachedSession({ role: 'staff', staffId: staffRow.id }, null, staffRow.trader_id);
          await backgroundSync(staffRow.trader_id);
        }
        return;
      }
      // Already showing cached data — just refresh quietly.
      await backgroundSync(cached.traderId);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signupTrader = useCallback(async (name, mobile, password) => {
    if (!name || !mobile || !password) {
      return { ok: false, error: 'Naam, mobile aur password zaroori hai' };
    }
    logEvent('signup_started');
    const res = await signUpTrader(name, mobile, password);
    if (!res.ok) {
      logEvent('signup_failed', { meta: { error: res.error } });
      return res;
    }
    const { data } = await supabase.auth.getSession();
    const id = data.session.user.id;
    setTraderAccount({ name, mobile });
    setTraderId(id);
    setSession({ role: 'trader' });
    saveCachedSession({ role: 'trader' }, { name, mobile }, id);
    logEvent('signup_completed', { traderId: id, actorRole: 'trader' });
    logEvent('subscription_trial_started', {
      traderId: id,
      actorRole: 'trader',
      meta: { trialDays: res.trialDays, expiresAt: res.expiresAt },
    });
    return { ok: true };
  }, []);

  const login = useCallback(async (mobile, password) => {
    const res = await loginWithMobile(mobile, password);
    if (!res.ok) return res;
    let id;
    if (res.role === 'trader') {
      setTraderAccount(res.traderAccount);
      const { data } = await supabase.auth.getSession();
      id = data.session.user.id;
      setTraderId(id);
      setSession({ role: 'trader' });
      saveCachedSession({ role: 'trader' }, res.traderAccount, id);
      await runSync(id);
    } else {
      const { data: staffRow } = await supabase.from('staff').select('trader_id').eq('id', res.staffId).single();
      id = staffRow.trader_id;
      setTraderId(id);
      setSession({ role: 'staff', staffId: res.staffId });
      saveCachedSession({ role: 'staff', staffId: res.staffId }, null, id);
      await runSync(id);
    }
    logEvent('login', { traderId: id, actorRole: res.role });
    reloadFromLocal();
    await fetchStaffVisibility(id);
    markSynced();
    return { ok: true };
  }, [reloadFromLocal, markSynced, fetchStaffVisibility]);

  // Trader-only: flips a staff-visibility toggle. Requires network since
  // it's a rare admin action, not queued offline like regular data entry.
  // Optimistic: the switch flips instantly in the UI; only rolled back
  // if the save actually fails (offline, or a real Supabase error).
  const updateStaffVisibility = useCallback(
    async (patch) => {
      const previous = staffVisibility;
      const next = { ...previous, ...patch };
      setStaffVisibility(next);
      saveCachedSession(sessionRef.current, traderAccountRef.current, traderId, next, subscriptionRef.current);

      if (!isOnlineRef.current) {
        setStaffVisibility(previous);
        saveCachedSession(sessionRef.current, traderAccountRef.current, traderId, previous, subscriptionRef.current);
        throw new Error('Internet chahiye setting change karne ke liye');
      }
      const { error } = await supabase.from('traders').update({ staff_visibility: next }).eq('id', traderId);
      if (error) {
        setStaffVisibility(previous);
        saveCachedSession(sessionRef.current, traderAccountRef.current, traderId, previous, subscriptionRef.current);
        throw error;
      }
    },
    [traderId, staffVisibility]
  );

  // Trader-only: add/remove/rename from their own list of bird types
  // (Settings tab) — same optimistic-with-rollback shape as
  // updateStaffVisibility, just an array of {key, label} instead of a
  // toggle map. Caller passes the full next array.
  const updateBirdTypes = useCallback(
    async (next) => {
      const previous = birdTypes;
      setBirdTypes(next);

      if (!isOnlineRef.current) {
        setBirdTypes(previous);
        throw new Error('Internet chahiye setting change karne ke liye');
      }
      const { error } = await supabase.from('traders').update({ bird_types: next }).eq('id', traderId);
      if (error) {
        setBirdTypes(previous);
        throw error;
      }
    },
    [traderId, birdTypes]
  );

  // Trader-only: how many idle minutes (no new reading, every line on
  // that side already weighed) before status auto-advances — same
  // optimistic-with-rollback shape as updateBirdTypes.
  const updateAutoAdvanceMinutes = useCallback(
    async (minutes) => {
      const previous = autoAdvanceMinutes;
      setAutoAdvanceMinutes(minutes);

      if (!isOnlineRef.current) {
        setAutoAdvanceMinutes(previous);
        throw new Error('Internet chahiye setting change karne ke liye');
      }
      const { error } = await supabase.from('traders').update({ auto_advance_minutes: minutes }).eq('id', traderId);
      if (error) {
        setAutoAdvanceMinutes(previous);
        throw error;
      }
    },
    [traderId, autoAdvanceMinutes]
  );

  // Looks up a bird type's current label from its (immutable) key — falls
  // back to the raw key so an order never shows blank if its bird type was
  // since deleted from the list.
  const birdTypeLabel = useCallback(
    (key) => birdTypes.find((bt) => bt.key === key)?.label || key || '',
    [birdTypes]
  );

  // Manual "Sync now" — same push+pull as backgroundSync, but surfaces
  // its own loading/error state for the Sync screen's button.
  const syncNow = useCallback(async () => {
    if (!isOnlineRef.current) {
      throw new Error('Internet nahi hai — connect hone ke baad try karein');
    }
    setSyncing(true);
    try {
      await runSync(traderId);
      reloadFromLocal();
      markSynced();
    } finally {
      setSyncing(false);
    }
  }, [traderId, reloadFromLocal, markSynced]);

  const logout = useCallback(async () => {
    if (isOnlineRef.current) {
      try {
        await logoutAuth();
      } catch {
        // Ignore — clearing local state below is what actually matters.
      }
    }
    clearCachedSession();
    clearLocalDb();
    setSession(null);
    setTraderAccount(null);
    setTraderId(null);
    setFarmers([]);
    setCustomers([]);
    setStaff([]);
    setOrders([]);
    setStaffVisibility(DEFAULT_STAFF_VISIBILITY);
    setSubscription(DEFAULT_SUBSCRIPTION);
    setSubscriptionWarningSeen(false);
    setLocked(false);
    setSubscriptionChecked(false);
    setBirdTypes(DEFAULT_BIRD_TYPES);
    setPendingCount(0);
  }, []);

  const dismissSubscriptionWarning = useCallback(() => {
    logEvent('subscription_skip_readonly', { traderId, actorRole: sessionRef.current?.role });
    setSubscriptionWarningSeen(true);
  }, [traderId]);

  const newId = () => Crypto.randomUUID();

  const addFarmer = useCallback(
    (farmer) => {
      const id = newId();
      const full = { id, mobile: '', area: '', district: '', state: '', pincode: '', archived: false, payments: [], deletedPaymentIds: [], ...farmer };
      localInsertFarmer(full);
      setFarmers((prev) => [...prev, full]);
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
      return id;
    },
    [traderId, backgroundSync]
  );

  const updateFarmer = useCallback(
    (id, patch) => {
      localUpdateFarmer(id, patch);
      setFarmers((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  const archiveFarmer = useCallback(
    (id, archived) => updateFarmer(id, { archived }),
    [updateFarmer]
  );

  // Functional-update primitive for a farmer's `payments` array — mirrors
  // updateOrder's shape (the local-db write happens INSIDE the setFarmers
  // updater, operating on whatever `f` React actually hands it) rather
  // than updateFarmer's "read farmers.find, compute a full replacement,
  // write it" shape. That second shape breaks when two payment actions
  // fire in the same tick (add a payment, then attach its photo) — the
  // second call's "current payments" read is captured before the first
  // call's state update has applied, so its replacement array is missing
  // the just-added payment and silently erases it. Routing every
  // payments-array mutation through this instead avoids that entirely.
  // `updater` normally returns just the new payments array (add/edit/photo
  // callers below). deletePaymentEntry instead returns
  // {payments, deletedPaymentIds} — a tombstone so a sync merge never lets
  // another device's still-undeleted copy of that payment come back (see
  // mergeById in offline/sync.js).
  const patchFarmerPayments = useCallback(
    (farmerId, updater) => {
      setFarmers((prev) =>
        prev.map((f) => {
          if (f.id !== farmerId) return f;
          const result = updater(f.payments || [], f.deletedPaymentIds || []);
          const payments = Array.isArray(result) ? result : result.payments;
          const deletedPaymentIds = Array.isArray(result) ? f.deletedPaymentIds || [] : result.deletedPaymentIds;
          const next = { ...f, payments, deletedPaymentIds };
          localUpdateFarmer(farmerId, { payments, deletedPaymentIds });
          return next;
        })
      );
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  // A payment recorded straight against the farmer's running due (Party
  // History screen) rather than tied to one order's "Paid Amount" — real
  // life doesn't always let a farmer's payment map to a single trip.
  // Just reduces totalDue in farmerLedger below; doesn't touch any order.
  const addFarmerPayment = useCallback(
    (farmerId, { date, amount, payeeName, paymentMode, note }) => {
      const paymentId = newId();
      patchFarmerPayments(farmerId, (payments) => [
        ...payments,
        { id: paymentId, date, amount: Number(amount), payeeName: payeeName || '', paymentMode: paymentMode || 'cash', note: note || '', createdAt: Date.now() },
      ]);
      return paymentId;
    },
    [patchFarmerPayments]
  );

  const addCustomer = useCallback(
    (customer) => {
      const id = newId();
      const full = { id, mobile: '', address: '', district: '', state: '', pincode: '', archived: false, payments: [], deletedPaymentIds: [], ...customer };
      localInsertCustomer(full);
      setCustomers((prev) => [...prev, full]);
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
      return id;
    },
    [traderId, backgroundSync]
  );

  const updateCustomer = useCallback(
    (id, patch) => {
      localUpdateCustomer(id, patch);
      setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  const archiveCustomer = useCallback(
    (id, archived) => updateCustomer(id, { archived }),
    [updateCustomer]
  );

  // See patchFarmerPayments — same reasoning, customer side.
  const patchCustomerPayments = useCallback(
    (customerId, updater) => {
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== customerId) return c;
          const result = updater(c.payments || [], c.deletedPaymentIds || []);
          const payments = Array.isArray(result) ? result : result.payments;
          const deletedPaymentIds = Array.isArray(result) ? c.deletedPaymentIds || [] : result.deletedPaymentIds;
          const next = { ...c, payments, deletedPaymentIds };
          localUpdateCustomer(customerId, { payments, deletedPaymentIds });
          return next;
        })
      );
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  // See addFarmerPayment — same idea, customer side.
  const addCustomerPayment = useCallback(
    (customerId, { date, amount, payeeName, paymentMode, note }) => {
      const paymentId = newId();
      patchCustomerPayments(customerId, (payments) => [
        ...payments,
        { id: paymentId, date, amount: Number(amount), payeeName: payeeName || '', paymentMode: paymentMode || 'cash', note: note || '', createdAt: Date.now() },
      ]);
      return paymentId;
    },
    [patchCustomerPayments]
  );

  const paymentsPatcherFor = (type) => (type === 'farmer' ? patchFarmerPayments : patchCustomerPayments);

  // Attaches a proof-of-payment photo to one payment entry already added
  // via addFarmerPayment/addCustomerPayment — same optimistic
  // local-then-upload shape as attachDharaPhoto, just patching a payment
  // inside the party's own `payments` array instead of an order line.
  const attachPaymentPhoto = useCallback(
    async (type, partyId, paymentId, localUri) => {
      const patchPayments = paymentsPatcherFor(type);
      const patchOne = (patch) =>
        patchPayments(partyId, (payments) => payments.map((p) => (p.id === paymentId ? { ...p, ...patch } : p)));
      patchOne({ photoUri: localUri, photoUploaded: false });
      if (!isOnlineRef.current) return;
      try {
        const url = await uploadPaymentPhoto(traderId, type, partyId, paymentId, localUri);
        patchOne({ photoUri: url, photoUploaded: true });
      } catch {
        // Local uri stays displayed; no retry affordance for this one
        // since it's a single one-off record, not a repeatedly-viewed
        // line — next successful sync will carry it up regardless.
      }
    },
    [patchFarmerPayments, patchCustomerPayments, traderId]
  );

  // Edit/delete for one ledger payment entry (Party History) — same
  // type-dispatch shape as attachPaymentPhoto.
  const updatePaymentEntry = useCallback(
    (type, partyId, paymentId, patch) => {
      paymentsPatcherFor(type)(partyId, (payments) =>
        payments.map((p) =>
          // Payments saved before time-tracking existed have no createdAt
          // at all — backfill it with "now" the first time one gets
          // edited, instead of leaving it permanently blank (00:00:00).
          p.id === paymentId ? { ...p, ...patch, createdAt: p.createdAt || Date.now(), updatedAt: Date.now() } : p
        )
      );
    },
    [patchFarmerPayments, patchCustomerPayments]
  );

  const deletePaymentEntry = useCallback(
    (type, partyId, paymentId) => {
      paymentsPatcherFor(type)(partyId, (payments, deletedPaymentIds) => ({
        payments: payments.filter((p) => p.id !== paymentId),
        deletedPaymentIds: deletedPaymentIds.includes(paymentId) ? deletedPaymentIds : [...deletedPaymentIds, paymentId],
      }));
    },
    [patchFarmerPayments, patchCustomerPayments]
  );

  const updateStaff = useCallback(
    (id, patch) => {
      localUpdateStaff(id, patch);
      setStaff((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  // Creating a staff account needs a second auth user — only the
  // create-staff edge function (service role) can do that, so this one
  // action genuinely requires being online.
  const addStaff = useCallback(async (s) => {
    if (!isOnlineRef.current) {
      throw new Error('Naya staff add karne ke liye internet chahiye');
    }
    const { data, error } = await supabase.functions.invoke('create-staff', {
      body: { name: s.name, mobile: s.mobile, role: s.role, password: s.password },
    });
    if (error) {
      // On a non-2xx response, supabase-js leaves `data` null and gives
      // back only a generic "Edge Function returned a non-2xx status
      // code" — the function's own {error: "..."} body (the actually
      // useful message) is sitting unread on error.context, a Response
      // object, so it has to be parsed out explicitly.
      let message = error.message;
      try {
        const body = await error.context?.json();
        if (body?.error) message = body.error;
      } catch {
        // Body wasn't JSON (or already consumed) — fall back to the
        // generic message rather than leaving the Alert blank.
      }
      throw new Error(message);
    }
    if (data?.error) {
      throw new Error(data.error);
    }
    const created = {
      id: data.staff.id,
      name: data.staff.name,
      mobile: data.staff.mobile,
      role: data.staff.role,
      active: true,
      payType: 'monthly',
      rate: 0,
      earnings: [],
      payments: [],
      deletedEarningIds: [],
      deletedPaymentIds: [],
    };
    localUpsertStaff(created);
    setStaff((prev) => [...prev, created]);
    // The create-staff edge function only knows name/mobile/role/password
    // — pay type/rate aren't set server-side yet, so route them through
    // the normal queued update path right after, same as editing them
    // later would.
    if (s.payType || s.rate) {
      updateStaff(created.id, { payType: s.payType || 'monthly', rate: Number(s.rate) || 0 });
    }
    return created.id;
  }, [updateStaff]);

  const toggleStaffActive = useCallback(
    (id) => {
      const target = staff.find((s) => s.id === id);
      if (!target) return;
      updateStaff(id, { active: target.active === false });
    },
    [staff, updateStaff]
  );

  // Same functional-update shape as patchFarmerPayments (see its own
  // comment) — staff just has TWO such arrays instead of one: `earnings`
  // (days/months worked, i.e. what they're owed) and `payments` (money
  // actually handed over, which can happen any time — mid-month advances,
  // not just at settlement). `key` picks which array + its own tombstone
  // list this call is touching.
  const patchStaffArray = useCallback(
    (staffId, key, updater) => {
      const deletedKey = key === 'earnings' ? 'deletedEarningIds' : 'deletedPaymentIds';
      setStaff((prev) =>
        prev.map((s) => {
          if (s.id !== staffId) return s;
          const result = updater(s[key] || [], s[deletedKey] || []);
          const items = Array.isArray(result) ? result : result.items;
          const deletedIds = Array.isArray(result) ? s[deletedKey] || [] : result.deletedIds;
          const next = { ...s, [key]: items, [deletedKey]: deletedIds };
          localUpdateStaff(staffId, { [key]: items, [deletedKey]: deletedIds });
          return next;
        })
      );
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  // Daily ('roz') staff: one entry per batch of days worked, amount
  // usually days × their per-day rate but left editable (a trader might
  // round it or pay a one-off bonus/deduction). Monthly staff: one entry
  // per month's salary — `days` stays null/unused for those.
  const addStaffEarning = useCallback(
    (staffId, { date, days, amount, note }) => {
      const earningId = newId();
      patchStaffArray(staffId, 'earnings', (earnings) => [
        ...earnings,
        { id: earningId, date, days: days ? Number(days) : null, amount: Number(amount) || 0, note: note || '', createdAt: Date.now() },
      ]);
      return earningId;
    },
    [patchStaffArray]
  );

  const deleteStaffEarning = useCallback(
    (staffId, earningId) => {
      patchStaffArray(staffId, 'earnings', (earnings, deletedIds) => ({
        items: earnings.filter((e) => e.id !== earningId),
        deletedIds: deletedIds.includes(earningId) ? deletedIds : [...deletedIds, earningId],
      }));
    },
    [patchStaffArray]
  );

  // Money actually paid to the staff — can land any time (mid-month
  // advance), independent of when an earning entry was logged. `forMonth`
  // ('YYYY-MM') is only meaningful for monthly staff — which month's
  // salary this payment counts toward, so due can be shown month-by-month
  // instead of one lump "total paid" that's meaningless once more than a
  // month's worth has gone through. Defaults to the payment date's own
  // month when not given (e.g. the auto-payment from a "Staff" expense).
  const addStaffPayment = useCallback(
    (staffId, { date, amount, paymentMode, note, forMonth }) => {
      const paymentId = newId();
      patchStaffArray(staffId, 'payments', (payments) => [
        ...payments,
        {
          id: paymentId,
          date,
          amount: Number(amount) || 0,
          paymentMode: paymentMode || 'cash',
          note: note || '',
          forMonth: forMonth || (date ? date.slice(0, 7) : null),
          createdAt: Date.now(),
        },
      ]);
      return paymentId;
    },
    [patchStaffArray]
  );

  const deleteStaffPayment = useCallback(
    (staffId, paymentId) => {
      patchStaffArray(staffId, 'payments', (payments, deletedIds) => ({
        items: payments.filter((p) => p.id !== paymentId),
        deletedIds: deletedIds.includes(paymentId) ? deletedIds : [...deletedIds, paymentId],
      }));
    },
    [patchStaffArray]
  );

  // Running payroll balance for one staff member — total earned (every
  // daily-batch/monthly-salary entry) minus total actually paid. Positive
  // due means the trader still owes them; negative (shown as advance)
  // means they've already been paid more than they've earned so far.
  const staffLedger = useCallback(
    (staffId) => {
      const member = staff.find((s) => s.id === staffId);
      const payments = member?.payments || [];
      const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const isMonthly = member?.payType === 'monthly';
      const rate = Number(member?.rate || 0);

      // Monthly staff have no manual "earning" entries at all — each
      // calendar month's fixed salary IS what's owed for that month. The
      // month a payment is TAGGED to only decides which months are in
      // scope for the breakdown below (plus the current month and one
      // month of backlog, always) — the actual money is pooled and
      // applied oldest-month-first (a waterfall), not rigidly kept inside
      // whichever single month it happened to be tagged to. That's what
      // lets a big lump payment tagged to the current month first clear
      // an older month still owed, with only the true leftover showing as
      // an advance — exactly how a trader thinks about "catching up" on
      // backlog, rather than one month showing a fat "advance" while an
      // earlier month is still sitting unpaid.
      let monthlyBreakdown = [];
      if (isMonthly) {
        const months = new Set();
        payments.forEach((p) => {
          const m = p.forMonth || (p.date ? p.date.slice(0, 7) : null);
          if (m) months.add(m);
        });
        const currentMonth = new Date().toISOString().slice(0, 7);
        const [cy, cm] = currentMonth.split('-').map(Number);
        const lastMonth = `${cm === 1 ? cy - 1 : cy}-${String(cm === 1 ? 12 : cm - 1).padStart(2, '0')}`;
        months.add(currentMonth);
        months.add(lastMonth);

        // Any pool left over once every known month is fully covered is a
        // genuine advance not tied to one specific month — surfaced only
        // in the overall due/advance total below, not attached to any one
        // month's row (every month here caps out at exactly its own rate).
        let pool = totalPaid;
        monthlyBreakdown = Array.from(months)
          .sort() // ascending (oldest first) — string-sortable 'YYYY-MM'
          .map((month) => {
            const applied = Math.max(0, Math.min(pool, rate));
            pool -= applied;
            const shortfall = rate - applied;
            return {
              month,
              paid: applied,
              rate,
              shortfall,
              status: shortfall <= 0 ? 'cleared' : applied > 0 ? 'partial' : 'due',
            };
          })
          .reverse(); // newest first, for display
      }

      const totalEarned = isMonthly ? rate : (member?.earnings || []).reduce((s, e) => s + Number(e.amount || 0), 0);
      // Computed from the raw totals (not summed from monthlyBreakdown's
      // per-month `paid`, which is clamped to at most one month's rate
      // each) so a pool leftover after every known month is covered still
      // shows up as an overall advance instead of silently disappearing.
      const net = isMonthly ? rate * monthlyBreakdown.length - totalPaid : totalEarned - totalPaid;
      return {
        // Monthly staff have no earning concept — any stray entry here
        // (e.g. logged before this distinction existed) is hidden rather
        // than left showing in a history list that otherwise never gets one.
        earnings: isMonthly ? [] : member?.earnings || [],
        payments,
        monthlyBreakdown,
        totalEarned,
        totalPaid,
        due: Math.max(0, net),
        advance: Math.max(0, -net),
      };
    },
    [staff]
  );

  const addOrder = useCallback(
    (order) => {
      const id = newId();
      const newOrder = {
        id,
        date: new Date().toISOString().slice(0, 10),
        createdAt: Date.now(),
        status: 'new',
        farmerLines: [],
        customerLines: [],
        vehicle: { vehicleNumber: '', ratePerKm: 0, startKm: 0, endKm: 0, totalKm: 0 },
        staffIds: [],
        expenses: [],
        // Tombstones — ids of weighings/expenses this device has deleted,
        // kept forever (not just removed from the array) so a sync merge
        // never resurrects one that another device's copy still has. See
        // mergeById in offline/sync.js.
        deletedIds: [],
        birdType: 'Broiler',
        mortalityCount: 0,
        mortalityWeightKg: 0,
        rejectedWeakCount: 0,
        rejectedWeakWeightKg: 0,
        rejectedWeakRate: 0,
        ...order,
      };
      localInsertOrder(newOrder);
      setOrders((prev) => [newOrder, ...prev]);
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
      return id;
    },
    [traderId, backgroundSync]
  );

  // A reading/photo tagged to a sub-farmer/sub-customer that no longer
  // exists (deleted — or left over from an earlier app version where
  // delete used to just hide the group instead of removing its readings)
  // would otherwise keep silently counting toward the order's amount/due
  // forever, with no card anywhere to even see it. Stripped out on every
  // single order write — not just a one-time startup migration — so it
  // can never survive past the very next save, however it got there.
  // Every id it removes is pushed into `removedIds` so the caller can add
  // them to the order's `deletedIds` tombstone list — without that, a
  // sync merge (see offline/sync.js) would just pull the very same
  // reading back in from a device/server copy that hasn't stripped it
  // yet, resurrecting the exact thing this was supposed to clean up.
  const stripOrphanedTags = (lines, subKey, removedIds) =>
    (lines || []).map((line) => {
      const validIds = new Set((line[subKey] || []).map((sp) => sp.id));
      const weighings = (line.weighings || []).filter((w) => {
        const keep = !w.subFarmerId || validIds.has(w.subFarmerId);
        if (!keep && w.id) removedIds.push(w.id);
        return keep;
      });
      const dharaPhotos = (line.dharaPhotos || []).filter((p) => {
        const keep = !p.subFarmerId || validIds.has(p.subFarmerId);
        if (!keep && p.id) removedIds.push(p.id);
        return keep;
      });
      if (weighings.length === (line.weighings || []).length && dharaPhotos.length === (line.dharaPhotos || []).length) {
        return line;
      }
      return { ...line, weighings, dharaPhotos };
    });

  const updateOrder = useCallback(
    (orderId, updater) => {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const merged = { ...o, ...updater(o) };
          const removedIds = [];
          // Orders saved before time-tracking existed have no createdAt at
          // all — backfill it with "now" the first time one gets touched,
          // instead of leaving it permanently blank (00:00:00 forever).
          const next = {
            ...merged,
            farmerLines: stripOrphanedTags(merged.farmerLines, 'subFarmers', removedIds),
            customerLines: stripOrphanedTags(merged.customerLines, 'subCustomers', removedIds),
            createdAt: o.createdAt || Date.now(),
            updatedAt: Date.now(),
          };
          if (removedIds.length) {
            const existingDeleted = next.deletedIds || o.deletedIds || [];
            next.deletedIds = Array.from(new Set([...existingDeleted, ...removedIds]));
          }
          localSaveOrder(next);
          return next;
        })
      );
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  const setOrderStatus = useCallback(
    (orderId, status) => {
      updateOrder(orderId, () => ({ status }));
    },
    [updateOrder]
  );

  // Archived orders stay in history (ledgers/summary still count them)
  // but drop out of the main orders list — for old/settled orders the
  // trader doesn't need to see day-to-day any more.
  const archiveOrder = useCallback(
    (orderId, archived) => {
      updateOrder(orderId, () => ({ archived }));
    },
    [updateOrder]
  );

  const updateVehicle = useCallback(
    (orderId, vehicle) => {
      updateOrder(orderId, (o) => ({ vehicle: { ...o.vehicle, ...vehicle } }));
    },
    [updateOrder]
  );

  const addWeighing = useCallback(
    (orderId, side, lineIndex, weighing) => {
      updateOrder(orderId, (o) => {
        const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        // createdAt lets the auto-status-advance check below know how
        // long it's been since the last reading on this order; id lets
        // the multi-device sync merge (offline/sync.js) and removeWeighing
        // below identify this exact reading instead of relying on its
        // position in the array.
        line.weighings = [...line.weighings, { ...weighing, id: newId(), createdAt: Date.now() }];
        lines[lineIndex] = line;
        // The very first farmer-side reading is the real-world signal that
        // loading has actually started — bump status right away rather
        // than waiting on the trader to remember to tap "Loading".
        const statusPatch = side === 'farmer' && o.status === 'new' ? { status: 'loading' } : {};
        return { [key]: lines, ...statusPatch };
      });
    },
    [updateOrder]
  );

  // Auto-advance order status once a stage is clearly finished, instead of
  // relying on the trader to remember to tap the next status chip. Only
  // moves FORWARD (loading→transit, transit→delivered) and never touches
  // "settled" — that one stays a deliberate trader action since it means
  // "I've checked the money and it's all accounted for". A stage counts as
  // finished once every line on that side has at least one reading AND the
  // most recent reading on that side is idle for at least
  // `autoAdvanceMinutes` (trader-configurable, Settings tab — default 30)
  // so a reading added mid-weighing doesn't instantly flip the status
  // while the trader is still mid-loading/mid-delivery.
  const ordersRef = useRef(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    const idleMs = autoAdvanceMinutes * 60 * 1000;
    const allLinesHaveReadings = (lines) => lines.length > 0 && lines.every((l) => l.weighings.length > 0);
    const lastReadingTime = (lines) =>
      lines.reduce((latest, l) => l.weighings.reduce((m, w) => Math.max(m, w.createdAt || 0), latest), 0);

    const tick = () => {
      const now = Date.now();
      ordersRef.current.forEach((o) => {
        if (o.archived) return;
        if (o.status === 'loading' && allLinesHaveReadings(o.farmerLines)) {
          const last = lastReadingTime(o.farmerLines);
          if (last && now - last >= idleMs) setOrderStatus(o.id, 'transit');
        } else if (o.status === 'transit' && allLinesHaveReadings(o.customerLines)) {
          const last = lastReadingTime(o.customerLines);
          if (last && now - last >= idleMs) setOrderStatus(o.id, 'delivered');
        }
      });
    };

    tick();
    const interval = setInterval(tick, 60 * 1000);
    return () => clearInterval(interval);
  }, [setOrderStatus, autoAdvanceMinutes]);

  const removeWeighing = useCallback(
    (orderId, side, lineIndex, weighingId) => {
      updateOrder(orderId, (o) => {
        const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        line.weighings = line.weighings.filter((w) => w.id !== weighingId);
        lines[lineIndex] = line;
        const deletedIds = o.deletedIds || [];
        return {
          [key]: lines,
          deletedIds: deletedIds.includes(weighingId) ? deletedIds : [...deletedIds, weighingId],
        };
      });
    },
    [updateOrder]
  );

  // Alternative to typing every scale reading: staff keeps the paper
  // "dhaar" tally as usual, enters one final pieces+weight total, and
  // attaches photo(s) of that paper as proof — more than one since a
  // single dhaar sheet often needs several shots (front/back, multiple
  // pages) to be readable. Each photo shows instantly (local uri);
  // swapped for the uploaded URL once online — if the upload fails, the
  // local uri stays put and the screen can retry that one photo.
  // `updateOrder`'s updater runs against whatever order state React
  // actually has at apply time (not a stale closure), so adding several
  // photos back-to-back never clobbers an earlier one — see
  // patchFarmerPayments above for why that distinction matters.
  const attachDharaPhoto = useCallback(
    async (orderId, side, lineIndex, localUri, subFarmerId) => {
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      const photoId = newId();
      const patchPhoto = (patch) =>
        updateOrder(orderId, (o) => {
          const lines = [...o[key]];
          const line = { ...lines[lineIndex] };
          line.dharaPhotos = (line.dharaPhotos || []).map((p) => (p.id === photoId ? { ...p, ...patch } : p));
          lines[lineIndex] = line;
          return { [key]: lines };
        });

      updateOrder(orderId, (o) => {
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        // Tagged the same way as a reading (see addWeighing) so a photo
        // added from one sub-party's own card (Loading/Delivery Weighing)
        // only ever shows up there, not on the main card too.
        line.dharaPhotos = [...(line.dharaPhotos || []), { id: photoId, uri: localUri, uploaded: false, subFarmerId: subFarmerId || undefined }];
        lines[lineIndex] = line;
        return { [key]: lines };
      });
      if (!isOnlineRef.current) return;
      try {
        const url = await uploadDharaPhoto(traderId, orderId, side, lineIndex, localUri);
        patchPhoto({ uri: url, uploaded: true });
      } catch {
        // Local uri stays displayed on this device; screen offers a
        // manual retry, and it'll also succeed on the next attempt
        // once back online.
      }
    },
    [traderId, updateOrder]
  );

  // Retries just the one photo that failed to upload, without touching
  // the rest of the line's photos.
  const retryDharaPhoto = useCallback(
    async (orderId, side, lineIndex, photoId, localUri) => {
      if (!isOnlineRef.current) return;
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      try {
        const url = await uploadDharaPhoto(traderId, orderId, side, lineIndex, localUri);
        updateOrder(orderId, (o) => {
          const lines = [...o[key]];
          const line = { ...lines[lineIndex] };
          if (photoId === 'legacy') {
            line.dharaPhotoUri = url;
            line.dharaPhotoUploaded = true;
          } else {
            line.dharaPhotos = (line.dharaPhotos || []).map((p) =>
              p.id === photoId ? { ...p, uri: url, uploaded: true } : p
            );
          }
          lines[lineIndex] = line;
          return { [key]: lines };
        });
      } catch {
        // Stays local; can retry again.
      }
    },
    [traderId, updateOrder]
  );

  const removeDharaPhoto = useCallback(
    (orderId, side, lineIndex, photoId) => {
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      updateOrder(orderId, (o) => {
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        if (photoId === 'legacy') {
          // Pre-multi-photo orders stored a single dharaPhotoUri/
          // dharaPhotoUploaded pair directly on the line instead of in
          // the dharaPhotos array — clear those instead.
          delete line.dharaPhotoUri;
          delete line.dharaPhotoUploaded;
        } else {
          line.dharaPhotos = (line.dharaPhotos || []).filter((p) => p.id !== photoId);
        }
        lines[lineIndex] = line;
        return { [key]: lines };
      });
    },
    [updateOrder]
  );

  const addExpense = useCallback(
    (orderId, expense) => {
      // id lets the multi-device sync merge (offline/sync.js) and
      // removeExpense below identify this exact entry instead of relying
      // on its position in the array.
      const expenseId = newId();
      // A "Staff" expense is money actually handed to one specific staff
      // member during this trip — instead of making the trader re-enter
      // it separately on Manage Staff, logging it here already lands on
      // that staff's payroll. Daily ('roz') staff have no fixed salary to
      // pay against, so it goes in as an EARNING (stays owed until the
      // trader separately records paying them in the staff Payment tab).
      // Monthly staff's due is just their fixed salary minus payments —
      // they have no earning concept at all — so for them this amount
      // goes straight in as a PAYMENT instead, reducing that due directly.
      // `staffEarningId`/`staffPaymentId` link back to whichever one was
      // created so deleting this expense also removes it, instead of
      // leaving an orphaned entry behind.
      let staffEarningId = null;
      let staffPaymentId = null;
      if (expense.type === 'Staff' && expense.staffId) {
        const order = orders.find((o) => o.id === orderId);
        const member = staff.find((s) => s.id === expense.staffId);
        const date = order?.date || new Date().toISOString().slice(0, 10);
        const note = `${t('order_hash')} #${shortOrderId(orderId)}${expense.note ? ` — ${expense.note}` : ''}`;
        if (member?.payType === 'monthly') {
          staffPaymentId = addStaffPayment(expense.staffId, { date, amount: expense.amount, paymentMode: 'cash', note });
        } else {
          staffEarningId = addStaffEarning(expense.staffId, { date, amount: expense.amount, note });
        }
      }
      updateOrder(orderId, (o) => ({
        expenses: [...o.expenses, { ...expense, id: expenseId, staffEarningId, staffPaymentId, createdAt: Date.now() }],
      }));
    },
    [updateOrder, orders, staff, addStaffEarning, addStaffPayment, t]
  );

  const removeExpense = useCallback(
    (orderId, expenseId) => {
      updateOrder(orderId, (o) => {
        const target = o.expenses.find((e) => e.id === expenseId);
        if (target?.staffEarningId && target.staffId) {
          deleteStaffEarning(target.staffId, target.staffEarningId);
        }
        if (target?.staffPaymentId && target.staffId) {
          deleteStaffPayment(target.staffId, target.staffPaymentId);
        }
        const deletedIds = o.deletedIds || [];
        return {
          expenses: o.expenses.filter((e) => e.id !== expenseId),
          deletedIds: deletedIds.includes(expenseId) ? deletedIds : [...deletedIds, expenseId],
        };
      });
    },
    [updateOrder, deleteStaffEarning, deleteStaffPayment]
  );

  // ---- calculation helpers ----
  // `weakPieces`/`weakWeightKg`/`weakRate` used to be a single second
  // price tier per line/sub-party (some birds turn out weak/unstable and
  // are billed at a lower rate). In practice a trader can end up with
  // MORE than one such batch on the very same party — e.g. a few lame
  // birds go to one buyer at one rate, a few more to someone else at a
  // different rate — so that single tier is now an array, `weakBatches`:
  // `[{id, pieces, weightKg, rate}, ...]`. An order saved before this
  // existed only has the old single `weakPieces`/`weakWeightKg`/
  // `weakRate` fields — resolveWeakBatches folds those into a single
  // "legacy" batch so every caller can just read `weakBatches` and never
  // special-case old data.
  const resolveWeakBatches = (entity, isPieceRate) => {
    const raw =
      Array.isArray(entity?.weakBatches) && entity.weakBatches.length > 0
        ? entity.weakBatches
        : Number(entity?.weakPieces || 0) > 0 || Number(entity?.weakWeightKg || 0) > 0
          ? [{ id: 'legacy', pieces: Number(entity.weakPieces || 0), weightKg: Number(entity.weakWeightKg || 0), rate: Number(entity.weakRate || 0) }]
          : [];
    return raw.map((b) => {
      const pieces = Number(b.pieces || 0);
      const weightKg = Number(b.weightKg || 0);
      const rate = Number(b.rate || 0);
      const quantity = isPieceRate ? pieces : weightKg;
      return { id: b.id, pieces, weightKg, rate, quantity, amount: quantity * rate };
    });
  };

  // A line's payment used to be one fixed {paymentMode, paidAmount,
  // paymentNote} — a trader often collects it across more than one visit,
  // part cash and part UPI/online, so it's now a list, `payments`
  // (`[{id, mode, amount, note}, ...]`). An order saved before this
  // existed only has the old single fields, folded into one "legacy"
  // entry here so it keeps showing/editing in place.
  const resolvePayments = (line) => {
    if (Array.isArray(line?.payments) && line.payments.length > 0) return line.payments;
    if (Number(line?.paidAmount || 0) > 0) {
      return [{ id: 'legacy', mode: line.paymentMode || 'Cash', amount: Number(line.paidAmount || 0), note: line.paymentNote || '' }];
    }
    return [];
  };

  // Fresh and weak/lame are always recorded as two SEPARATE readings
  // (the trader weighs/counts them apart, never one combined reading
  // later split into a subset) — so weak/lame is always additive, ON
  // TOP of the normal reading total, on both the loading (farmer) and
  // delivery (customer) side alike. `additiveWeak` is always true in
  // practice; the parameter stays (default false) only so callers are
  // explicit about it rather than relying on a hidden default.
  const lineTotals = (line, { additiveWeak = true } = {}) => {
    const readingPieces = line.weighings.reduce((s, w) => s + Number(w.pieces || 0), 0);
    const readingWeightKg = line.weighings.reduce((s, w) => s + Number(w.weightKg || 0), 0);
    const isPieceRate = line.rateUnit === 'piece';
    const weakBatches = resolveWeakBatches(line, isPieceRate);
    const weakPieces = weakBatches.reduce((s, b) => s + b.pieces, 0);
    const weakWeightKg = weakBatches.reduce((s, b) => s + b.weightKg, 0);
    const weakAmountFromBatches = weakBatches.reduce((s, b) => s + b.amount, 0);

    const normalPieces = additiveWeak ? readingPieces : Math.max(0, readingPieces - weakPieces);
    const normalWeightKg = additiveWeak ? readingWeightKg : Math.max(0, readingWeightKg - weakWeightKg);
    const pieces = additiveWeak ? readingPieces + weakPieces : readingPieces;
    const weightKg = additiveWeak ? readingWeightKg + weakWeightKg : readingWeightKg;
    const normalQuantity = isPieceRate ? normalPieces : normalWeightKg;
    const weakQuantity = isPieceRate ? weakPieces : weakWeightKg;
    // A single back-compat "rate" for callers that only want one number
    // (e.g. a receipt line that shows "₹X/kg") — the real per-batch rates
    // live in weakBatches itself for anything that needs the full detail.
    const weakRate = weakQuantity > 0 ? weakAmountFromBatches / weakQuantity : weakBatches[0]?.rate || 0;
    const weakHasMixedRates = weakBatches.length > 1 && weakBatches.some((b) => b.rate !== weakBatches[0].rate);

    // Readings tagged to a sub-farmer/sub-customer that has ITS OWN rate
    // (see addSubParty) are billed separately at that rate instead of
    // pooling into the line's — lets one delivery mix bird types/rates for
    // the same party (e.g. Sonali @200, Broiler @150 to the same customer
    // on the same trip) without needing a separate order. A sub-party
    // used only for reporting (no rate of its own — the common case, see
    // NewOrderScreen's "+ Multiple farmer/location add karein") stays
    // pooled with the untagged readings and billed at the line's own
    // rate, exactly as before this existed, so orders that already use
    // sub-party tags purely for grouping are unaffected. The weak/
    // lame-bird discount tier above only ever applies to that pooled
    // portion.
    const subParties = line.subFarmers || line.subCustomers || [];
    const customRateFor = (id) => {
      const sp = id && subParties.find((s) => s.id === id);
      return sp && Number(sp.rate) > 0 ? Number(sp.rate) : null;
    };
    let pooledPieces = 0;
    let pooledWeightKg = 0;
    const ratedBuckets = {};
    line.weighings.forEach((w) => {
      // A reading's own baked-in rate (see removeSubParty — set when the
      // group that used to price it gets deleted) always wins over a
      // live sub-party lookup, so its amount never silently changes
      // after the group it came from is gone.
      const ownRate = Number(w.rate) > 0 ? Number(w.rate) : null;
      const customRate = ownRate ?? customRateFor(w.subFarmerId);
      if (customRate == null) {
        pooledPieces += Number(w.pieces || 0);
        pooledWeightKg += Number(w.weightKg || 0);
        return;
      }
      // Readings sharing a sub-party stay one bucket (keyed by id); a
      // baked own-rate with no sub-party (its group was deleted) gets
      // bucketed by that rate instead, so two differently-priced deleted
      // groups don't get blended into one amount.
      const bucketKey = w.subFarmerId || `rate:${customRate}`;
      if (!ratedBuckets[bucketKey]) ratedBuckets[bucketKey] = { pieces: 0, weightKg: 0, rate: customRate, subFarmerId: w.subFarmerId || null };
      ratedBuckets[bucketKey].pieces += Number(w.pieces || 0);
      ratedBuckets[bucketKey].weightKg += Number(w.weightKg || 0);
    });
    const pooledQuantity = isPieceRate ? pooledPieces : pooledWeightKg;
    const pooledNormalQuantity = additiveWeak ? pooledQuantity : Math.max(0, pooledQuantity - weakQuantity);
    const pooledNormalAmount = pooledNormalQuantity * Number(line.rate || 0);
    // Each rated sub-party can have its own lame/weak-bird tier too (see
    // updateSubParty) — same additive-vs-subset rule as the pooled
    // portion above, just scoped to that one group's own quantity/rate.
    const ratedAmount = Object.values(ratedBuckets).reduce((sum, b) => {
      const sp = b.subFarmerId && subParties.find((s) => s.id === b.subFarmerId);
      const bWeakBatches = resolveWeakBatches(sp, isPieceRate);
      const bWeakQuantity = bWeakBatches.reduce((s, wb) => s + wb.quantity, 0);
      const bWeakAmount = bWeakBatches.reduce((s, wb) => s + wb.amount, 0);
      const bQuantity = isPieceRate ? b.pieces : b.weightKg;
      const bNormalQuantity = additiveWeak ? bQuantity : Math.max(0, bQuantity - bWeakQuantity);
      const bNormalAmount = bNormalQuantity * b.rate;
      return sum + bNormalAmount + bWeakAmount;
    }, 0);
    const normalAmount = pooledNormalAmount + ratedAmount;

    const weakAmount = weakAmountFromBatches;
    // What the weak portion would have earned at the normal rate, minus
    // what it actually earned — the revenue given up by discounting it.
    const weakLoss = weakQuantity * Number(line.rate || 0) - weakAmount;
    const amount = normalAmount + weakAmount;
    const avgWeight = pieces > 0 ? weightKg / pieces : 0;
    // A line's payment used to be one fixed mode/amount/note — but a
    // trader often collects it in more than one go, part cash and part
    // UPI/online, so it's now a list, `payments`. An order saved before
    // this existed only has the old single paymentMode/paidAmount/
    // paymentNote — resolvePayments folds that into a single "legacy"
    // entry so it still shows up and nothing silently loses money already
    // recorded.
    const payments = resolvePayments(line);
    const paidAmount = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const due = amount - paidAmount;
    // Blended per-unit rate across pooled + rated portions — for display
    // (e.g. Party History's ledger row) where a single "rate" column has
    // to summarize an order that may actually be billed at several rates.
    const effectiveRate = normalQuantity > 0 ? normalAmount / normalQuantity : Number(line.rate || 0);
    return {
      pieces,
      weightKg,
      normalPieces,
      normalWeightKg,
      normalQuantity,
      normalAmount,
      weakPieces,
      weakWeightKg,
      weakQuantity,
      weakRate,
      weakAmount,
      weakLoss,
      weakBatches,
      weakHasMixedRates,
      amount,
      avgWeight,
      payments,
      paidAmount,
      due,
      effectiveRate,
    };
  };

  // Per-sub-farmer breakdown of a line's weighings, for when one
  // registered farmer's load actually came from several of their own
  // sub-farmers (see NewOrderScreen's "+ Multiple farmer/location add
  // karein") and the trader wants to see each one's weight separately, or
  // was billed at its own rate (see addSubParty — AddReadingScreen's
  // "+ Add new farmer/customer (different rate)"). Readings with no
  // subFarmerId (the common case) land in a single `null`-keyed
  // "unassigned" bucket, billed at the line's own rate.
  const subFarmerTotals = (line, { additiveWeak = true } = {}) => {
    const subParties = line.subFarmers || line.subCustomers || [];
    const isPieceRate = line.rateUnit === 'piece';
    const buckets = {};
    line.weighings.forEach((w) => {
      const key = w.subFarmerId || '__unassigned__';
      if (!buckets[key]) buckets[key] = { subFarmerId: w.subFarmerId || null, pieces: 0, weightKg: 0 };
      buckets[key].pieces += Number(w.pieces || 0);
      buckets[key].weightKg += Number(w.weightKg || 0);
    });
    return Object.values(buckets).map((b) => {
      const sp = b.subFarmerId && subParties.find((s) => s.id === b.subFarmerId);
      const rate = sp && Number(sp.rate) > 0 ? Number(sp.rate) : Number(line.rate || 0);
      // A named sub-party can carry its own lame/weak-bird batches (see
      // updateSubParty/resolveWeakBatches) — same shape as the line's
      // own weakBatches, just scoped to this one group.
      const weakBatches = resolveWeakBatches(sp, isPieceRate);
      const weakPieces = weakBatches.reduce((s, wb) => s + wb.pieces, 0);
      const weakWeightKg = weakBatches.reduce((s, wb) => s + wb.weightKg, 0);
      const weakAmount = weakBatches.reduce((s, wb) => s + wb.amount, 0);
      const quantity = isPieceRate ? b.pieces : b.weightKg;
      const weakQuantity = isPieceRate ? weakPieces : weakWeightKg;
      const weakRate = weakQuantity > 0 ? weakAmount / weakQuantity : weakBatches[0]?.rate || 0;
      const weakHasMixedRates = weakBatches.length > 1 && weakBatches.some((wb) => wb.rate !== weakBatches[0].rate);
      const normalQuantity = additiveWeak ? quantity : Math.max(0, quantity - weakQuantity);
      const normalAmount = normalQuantity * rate;
      return {
        ...b,
        avgWeight: b.pieces > 0 ? b.weightKg / b.pieces : 0,
        rate,
        birdType: (sp && sp.birdType) || null,
        weakPieces,
        weakWeightKg,
        weakQuantity,
        weakRate,
        weakBatches,
        weakHasMixedRates,
        normalQuantity,
        normalAmount,
        weakAmount,
        amount: normalAmount + weakAmount,
      };
    });
  };

  // Adds a new sub-farmer/sub-customer to a line ON THE FLY from the
  // reading screen itself (AddReadingScreen), optionally with its own
  // rate/bird type — unlike NewOrderScreen's predefined "+ Add another"
  // list, this is for when the trader only discovers mid-weighing that
  // today's load needs a second price tier (a different bird type at a
  // different rate for the same party). Leaving rate blank keeps it
  // purely informational, pooled at the line's own rate (same as every
  // sub-party before this existed) — see lineTotals above.
  const addSubParty = useCallback(
    (orderId, side, lineIndex, { name, location, rate, birdType }) => {
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      const listKey = side === 'farmer' ? 'subFarmers' : 'subCustomers';
      const id = newId();
      updateOrder(orderId, (o) => {
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        line[listKey] = [
          ...(line[listKey] || []),
          { id, name: (name || '').trim(), location: (location || '').trim(), rate: Number(rate) || 0, birdType: birdType || '' },
        ];
        lines[lineIndex] = line;
        return { [key]: lines };
      });
      return id;
    },
    [updateOrder]
  );

  // Edits an existing sub-farmer/sub-customer's name/rate/bird type (and
  // optionally its own lame/weak-bird tier — see lineTotals/
  // subFarmerTotals) in place. Its readings stay tagged to it by id, so
  // this never touches them.
  const updateSubParty = useCallback(
    (orderId, side, lineIndex, subPartyId, { name, location, rate, birdType, weakPieces, weakWeightKg, weakRate, weakBatches }) => {
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      const listKey = side === 'farmer' ? 'subFarmers' : 'subCustomers';
      updateOrder(orderId, (o) => {
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        line[listKey] = (line[listKey] || []).map((sp) =>
          sp.id === subPartyId
            ? {
                ...sp,
                name: name !== undefined ? name.trim() : sp.name,
                location: location !== undefined ? location.trim() : sp.location,
                rate: rate !== undefined ? Number(rate) || 0 : sp.rate,
                birdType: birdType !== undefined ? birdType : sp.birdType,
                // weakBatches (the current, multi-batch way of recording
                // lame birds) takes over from the old single
                // weakPieces/weakWeightKg/weakRate fields once set —
                // resolveWeakBatches only falls back to those old fields
                // when weakBatches is missing/empty, so passing an empty
                // array here (all batches removed) must still win.
                weakPieces: weakPieces !== undefined ? Number(weakPieces) || 0 : sp.weakPieces,
                weakWeightKg: weakWeightKg !== undefined ? Number(weakWeightKg) || 0 : sp.weakWeightKg,
                weakRate: weakRate !== undefined ? Number(weakRate) || 0 : sp.weakRate,
                weakBatches: weakBatches !== undefined ? weakBatches : sp.weakBatches,
              }
            : sp
        );
        lines[lineIndex] = line;
        return { [key]: lines };
      });
    },
    [updateOrder]
  );

  // Removes a sub-farmer/sub-customer — a real delete: its own readings
  // (and photos) go with it, so its weight and amount both actually
  // disappear from the order, not just its card. (An earlier version of
  // this tried to keep billing for a deleted group's readings at a
  // frozen rate so the due wouldn't change — but that's backwards from
  // what a trader actually wants: delete is for undoing a mistaken group/
  // reading, and its due should disappear right along with it.)
  const removeSubParty = useCallback(
    (orderId, side, lineIndex, subPartyId) => {
      const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
      const listKey = side === 'farmer' ? 'subFarmers' : 'subCustomers';
      updateOrder(orderId, (o) => {
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        // Every id removed here goes into `deletedIds` (same tombstone
        // list removeWeighing/removeExpense use) — without it, a sync
        // merge (offline/sync.js) would just pull these exact readings
        // back in from a device/server copy that hasn't deleted them yet,
        // resurrecting a group that was supposed to be gone for good.
        const removedWeighingIds = line.weighings.filter((w) => w.subFarmerId === subPartyId && w.id).map((w) => w.id);
        const removedPhotoIds = (line.dharaPhotos || []).filter((p) => p.subFarmerId === subPartyId && p.id).map((p) => p.id);
        line[listKey] = (line[listKey] || []).filter((sp) => sp.id !== subPartyId);
        line.weighings = line.weighings.filter((w) => w.subFarmerId !== subPartyId);
        line.dharaPhotos = (line.dharaPhotos || []).filter((p) => p.subFarmerId !== subPartyId);
        lines[lineIndex] = line;
        const existingDeleted = o.deletedIds || [];
        const deletedIds = Array.from(new Set([...existingDeleted, ...removedWeighingIds, ...removedPhotoIds]));
        return { [key]: lines, deletedIds };
      });
    },
    [updateOrder]
  );

  const orderTotals = (order) => {
    const farmerTotals = order.farmerLines.map((l) => lineTotals(l, { additiveWeak: true }));
    const customerTotals = order.customerLines.map((l) => lineTotals(l, { additiveWeak: true }));

    const pickupWeight = farmerTotals.reduce((s, t) => s + t.weightKg, 0);
    const deliveryWeight = customerTotals.reduce((s, t) => s + t.weightKg, 0);
    const pickupPieces = farmerTotals.reduce((s, t) => s + t.pieces, 0);
    const deliveryPieces = customerTotals.reduce((s, t) => s + t.pieces, 0);
    // A trade is priced either per-kg or per-piece — set per party when a
    // line is added — and in practice a whole order is one or the other (a
    // trader doesn't mix the two within the same trip). Taking just the
    // FIRST line's unit broke down the moment a later line used the other
    // one: that line's own real quantity is still billed correctly, but
    // its physical pieces/kg would silently vanish from pickupWeight/
    // shortageQty/shortagePct/avgRate, since those pick ONE number
    // (pickupWeight OR pickupPieces) for the whole side. Picking whichever
    // unit accounts for most of that side's money, instead of just list
    // order, is a better default for the common (non-mixed) case; the
    // farmerUnitsMixed/customerUnitsMixed flags below let the UI warn the
    // trader instead of silently showing a wrong number when lines really
    // do disagree.
    const farmerLineUnits = order.farmerLines.map((l) => (l.rateUnit === 'piece' ? 'piece' : 'kg'));
    const customerLineUnits = order.customerLines.map((l) => (l.rateUnit === 'piece' ? 'piece' : 'kg'));
    const farmerTotalAmount = farmerTotals.reduce((s, t) => s + t.amount, 0);
    const farmerPieceAmount = farmerTotals.reduce((s, t, i) => s + (farmerLineUnits[i] === 'piece' ? t.amount : 0), 0);
    const customerTotalAmount = customerTotals.reduce((s, t) => s + t.amount, 0);
    const customerPieceAmount = customerTotals.reduce((s, t, i) => s + (customerLineUnits[i] === 'piece' ? t.amount : 0), 0);
    const pickupUnit =
      farmerTotalAmount > 0 ? (farmerPieceAmount > farmerTotalAmount / 2 ? 'piece' : 'kg') : farmerLineUnits[0] || 'kg';
    const deliveryUnit =
      customerTotalAmount > 0 ? (customerPieceAmount > customerTotalAmount / 2 ? 'piece' : 'kg') : customerLineUnits[0] || 'kg';
    const farmerUnitsMixed = farmerLineUnits.some((u) => u !== farmerLineUnits[0]);
    const customerUnitsMixed = customerLineUnits.some((u) => u !== customerLineUnits[0]);
    const purchaseCost = farmerTotals.reduce((s, t) => s + t.amount, 0);
    const customerDue = customerTotals.reduce((s, t) => s + t.due, 0);
    const farmerDue = farmerTotals.reduce((s, t) => s + t.due, 0);

    // Weak pieces a customer refused outright, resold to someone else and
    // only logged on the Mortality & Weak Pieces screen (not re-entered on
    // that other customer's own delivery line) — this is the only place
    // that revenue is recorded, so it has to be folded into saleRevenue
    // directly rather than coming from a customer line like the rest.
    const rejectedWeakCount = Number(order.rejectedWeakCount || 0);
    const rejectedWeakWeightKg = Number(order.rejectedWeakWeightKg || 0);
    const rejectedWeakRate = Number(order.rejectedWeakRate || 0);
    const rejectedWeakAmount = rejectedWeakWeightKg * rejectedWeakRate;

    const saleRevenue = customerTotals.reduce((s, t) => s + t.amount, 0) + rejectedWeakAmount;

    // Delivery revenue split into its two price tiers — normal-rate birds
    // vs. weak/unstable ones sold at a discount — so the P&L can show
    // each as its own weight × rate = amount line instead of one blended
    // number. normalDeliveryAmount + weakAmountTotal === saleRevenue.
    const normalDeliveryWeightKg = customerTotals.reduce((s, t) => s + t.normalWeightKg, 0);
    const normalDeliveryAmount = customerTotals.reduce((s, t) => s + t.normalAmount, 0);
    const weakWeightKgTotal = customerTotals.reduce((s, t) => s + t.weakWeightKg, 0);
    const weakAmountTotal = customerTotals.reduce((s, t) => s + t.weakAmount, 0);
    const weakPiecesTotal = customerTotals.reduce((s, t) => s + t.weakPieces, 0);
    const normalDeliveryPieces = customerTotals.reduce((s, t) => s + Math.max(0, t.pieces - t.weakPieces), 0);
    const avgDeliveryRate =
      deliveryUnit === 'piece'
        ? normalDeliveryPieces > 0
          ? normalDeliveryAmount / normalDeliveryPieces
          : 0
        : normalDeliveryWeightKg > 0
          ? normalDeliveryAmount / normalDeliveryWeightKg
          : 0;
    const avgWeakRate =
      deliveryUnit === 'piece'
        ? weakPiecesTotal > 0
          ? weakAmountTotal / weakPiecesTotal
          : 0
        : weakWeightKgTotal > 0
          ? weakAmountTotal / weakWeightKgTotal
          : 0;

    const vehicleCost = Number(order.vehicle.ratePerKm || 0) * Number(order.vehicle.totalKm || 0);
    const expenseTotal = order.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

    // Shortage is "what was picked up minus what was delivered", measured
    // in whichever unit the order is actually priced in — kg normally,
    // but pieces for a piece-only trade where weight may never get
    // entered (pickupWeight/deliveryWeight would just be 0 there).
    // Subtracting pickupQty from deliveryQty only makes sense when both
    // sides were measured in the SAME unit — if the farmer side ended up
    // priced in kg but the customer side in piece (or vice versa),
    // "shortage" would blend a weight with a piece count into one
    // meaningless number. shortageUnitMismatch flags that case so the UI
    // can say the number isn't reliable instead of silently showing one;
    // shortageQty/shortagePct/shortageValue fall back to 0 rather than
    // NaN/garbage so nothing downstream that adds them up breaks.
    const shortageUnit = pickupUnit;
    const shortageUnitMismatch = pickupUnit !== deliveryUnit;
    const pickupQty = pickupUnit === 'piece' ? pickupPieces : pickupWeight;
    const deliveryQty = deliveryUnit === 'piece' ? deliveryPieces : deliveryWeight;
    const shortageQty = shortageUnitMismatch ? 0 : pickupQty - deliveryQty;
    const shortagePct = !shortageUnitMismatch && pickupQty > 0 ? (shortageQty / pickupQty) * 100 : 0;
    const avgRate = pickupQty > 0 ? purchaseCost / pickupQty : 0;
    const shortageValue = shortageQty * avgRate;

    // Mortality is a known, named cause of the shortage (birds that died in
    // transit, before reaching any customer — so it's an order-level fact,
    // not tied to one customer's line) — broken out so the trader can see
    // how much is "explained" vs. unexplained (handling, stress, theft,
    // ...). This never changes shortageQty/shortagePct themselves. Tracked
    // as a bird count for a piece-priced order, kg for a weight-priced one.
    const mortalityCount = Number(order.mortalityCount || 0);
    // Mortality is conceptually a slice of the total shortage, so it can
    // never be negative or bigger than the shortage itself — clamped here
    // so a stray/garbage value in the stored data can't flip "other
    // shortage" into a nonsense (e.g. larger-than-total) number.
    const rawMortalityQty = shortageUnit === 'piece' ? mortalityCount : Number(order.mortalityWeightKg || 0);
    const mortalityQty = Math.min(Math.max(rawMortalityQty, 0), Math.max(shortageQty, 0));
    const otherShortageQty = shortageQty - mortalityQty;
    const otherShortagePct = pickupQty > 0 ? (otherShortageQty / pickupQty) * 100 : 0;
    // Both slices priced at the farmer's average purchase rate — that's
    // the money the trader actually paid for the quantity that never made
    // it to a customer, split by whether mortality explains it or not.
    const mortalityAmount = mortalityQty * avgRate;
    const otherShortageAmount = otherShortageQty * avgRate;

    // How much revenue was given up because some delivered pieces were
    // weak/unstable and sold at a lower rate instead of the line's normal
    // rate — already baked into saleRevenue/grossProfit above, this is
    // just the visible breakdown of that impact.
    const weakPiecesLoss = customerTotals.reduce((s, t) => s + (t.weakLoss || 0), 0);

    const grossProfit = saleRevenue - purchaseCost;
    const netProfit = grossProfit - vehicleCost - expenseTotal;

    return {
      farmerTotals,
      customerTotals,
      pickupWeight,
      pickupPieces,
      deliveryWeight,
      deliveryPieces,
      pickupUnit,
      deliveryUnit,
      farmerUnitsMixed,
      customerUnitsMixed,
      shortageUnitMismatch,
      purchaseCost,
      saleRevenue,
      customerDue,
      farmerDue,
      vehicleCost,
      expenseTotal,
      normalDeliveryWeightKg,
      normalDeliveryPieces,
      normalDeliveryAmount,
      weakWeightKgTotal,
      weakPiecesTotal,
      weakAmountTotal,
      rejectedWeakCount,
      rejectedWeakWeightKg,
      rejectedWeakRate,
      rejectedWeakAmount,
      avgRate,
      avgDeliveryRate,
      avgWeakRate,
      shortageUnit,
      shortageQty,
      shortagePct,
      shortageValue,
      mortalityCount,
      mortalityQty,
      mortalityAmount,
      otherShortageQty,
      otherShortagePct,
      otherShortageAmount,
      weakPiecesLoss,
      grossProfit,
      netProfit,
    };
  };

  const overallSummary = (dateFrom, dateTo) => {
    const filtered = orders.filter((o) => {
      if (o.archived) return false;
      if (dateFrom && o.date < dateFrom) return false;
      if (dateTo && o.date > dateTo) return false;
      return true;
    });
    const totals = filtered.map(orderTotals);
    const sum = (key) => totals.reduce((s, t) => s + t[key], 0);

    // Standalone ledger payments (Party History's "+ Payment add karein")
    // aren't tied to any order, so they never show up in orderTotals —
    // without this, due here would stay stuck even after a payment that
    // already cleared it on the farmer/customer's own ledger screen.
    const inRange = (d) => (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo);
    const paymentsTotal = (parties) =>
      parties.reduce(
        (s, p) => s + (p.payments || []).filter((pay) => inRange(pay.date)).reduce((ps, pay) => ps + Number(pay.amount || 0), 0),
        0
      );

    return {
      orderCount: filtered.length,
      pickupWeight: sum('pickupWeight'),
      deliveryWeight: sum('deliveryWeight'),
      purchaseCost: sum('purchaseCost'),
      saleRevenue: sum('saleRevenue'),
      customerDue: Math.max(0, sum('customerDue') - paymentsTotal(customers)),
      farmerDue: Math.max(0, sum('farmerDue') - paymentsTotal(farmers)),
      vehicleCost: sum('vehicleCost'),
      expenseTotal: sum('expenseTotal'),
      grossProfit: sum('grossProfit'),
      netProfit: sum('netProfit'),
    };
  };

  const farmerLedger = useCallback(
    (farmerId) => {
      const rows = [];
      orders.forEach((o) => {
        if (o.archived) return;
        o.farmerLines.forEach((line) => {
          if (line.farmerId !== farmerId) return;
          const lt = lineTotals(line, { additiveWeak: true });
          const ot = orderTotals(o);
          // One order can carry multiple bird-type/rate groups (main +
          // named sub-farmers) billed at different rates — a single
          // blended pieces/weight/rate line would hide that. `groups`
          // keeps each one's own numbers so history can show them
          // separately, with the existing pieces/weightKg/rate/amount
          // above staying the GROSS total across all of them.
          const groups = subFarmerTotals(line, { additiveWeak: true })
            .filter((b) => b.pieces > 0)
            .map((b) => ({
              label: (b.subFarmerId && (line.subFarmers || []).find((s) => s.id === b.subFarmerId)?.name) || null,
              birdType: birdTypeLabel(b.birdType || line.birdType || o.birdType),
              pieces: b.pieces,
              weightKg: b.weightKg,
              rate: b.rate,
              amount: b.amount,
              normalAmount: b.normalAmount,
              weakBatches: b.weakBatches,
            }));
          rows.push({
            orderId: o.id,
            date: o.date,
            rate: lt.effectiveRate,
            rateUnit: line.rateUnit,
            pieces: lt.pieces,
            weightKg: lt.weightKg,
            normalQuantity: lt.normalQuantity,
            amount: lt.amount,
            normalAmount: lt.normalAmount,
            weakBatches: lt.weakBatches,
            due: lt.due,
            groups,
            shortageQty: ot.shortageQty,
            shortagePct: ot.shortagePct,
            expenseTotal: ot.expenseTotal,
            staffIds: o.staffIds,
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
          });
        });
      });
      const payments = farmers.find((f) => f.id === farmerId)?.payments || [];
      const paymentsTotal = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      // netDue > 0 means still owed; < 0 means paid more than owed, i.e.
      // the farmer is carrying a credit/advance for next time.
      const netDue = rows.reduce((s, r) => s + r.due, 0) - paymentsTotal;
      const totalDue = Math.max(0, netDue);
      const totalAdvance = Math.max(0, -netDue);
      const avgRate = rows.length ? rows.reduce((s, r) => s + r.rate, 0) / rows.length : 0;
      const avgShortagePct = rows.length
        ? rows.reduce((s, r) => s + r.shortagePct, 0) / rows.length
        : 0;
      const totalSale = rows.reduce((s, r) => s + r.amount, 0);
      const amountPaid = rows.reduce((s, r) => s + (r.amount - r.due), 0) + paymentsTotal;
      return { rows, payments, totalDue, totalAdvance, avgRate, avgShortagePct, totalSale, amountPaid };
    },
    [orders, farmers, birdTypeLabel]
  );

  const customerLedger = useCallback(
    (customerId) => {
      const rows = [];
      orders.forEach((o) => {
        if (o.archived) return;
        o.customerLines.forEach((line) => {
          if (line.customerId !== customerId) return;
          const lt = lineTotals(line);
          const ot = orderTotals(o);
          const groups = subFarmerTotals(line)
            .filter((b) => b.pieces > 0)
            .map((b) => ({
              label: (b.subFarmerId && (line.subCustomers || []).find((s) => s.id === b.subFarmerId)?.name) || null,
              birdType: birdTypeLabel(b.birdType || line.birdType || o.birdType),
              pieces: b.pieces,
              weightKg: b.weightKg,
              rate: b.rate,
              amount: b.amount,
              normalAmount: b.normalAmount,
              weakBatches: b.weakBatches,
            }));
          rows.push({
            orderId: o.id,
            date: o.date,
            rate: lt.effectiveRate,
            rateUnit: line.rateUnit,
            pieces: lt.pieces,
            weightKg: lt.weightKg,
            normalQuantity: lt.normalQuantity,
            amount: lt.amount,
            normalAmount: lt.normalAmount,
            weakBatches: lt.weakBatches,
            due: lt.due,
            groups,
            shortageQty: ot.shortageQty,
            shortagePct: ot.shortagePct,
            expenseTotal: ot.expenseTotal,
            staffIds: o.staffIds,
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
          });
        });
      });
      const payments = customers.find((c) => c.id === customerId)?.payments || [];
      const paymentsTotal = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      // netDue > 0 means still owed; < 0 means paid more than owed, i.e.
      // the customer is carrying a credit/advance for next time.
      const netDue = rows.reduce((s, r) => s + r.due, 0) - paymentsTotal;
      const totalDue = Math.max(0, netDue);
      const totalAdvance = Math.max(0, -netDue);
      const avgRate = rows.length ? rows.reduce((s, r) => s + r.rate, 0) / rows.length : 0;
      const avgShortagePct = rows.length
        ? rows.reduce((s, r) => s + r.shortagePct, 0) / rows.length
        : 0;
      const totalSale = rows.reduce((s, r) => s + r.amount, 0);
      const amountPaid = rows.reduce((s, r) => s + (r.amount - r.due), 0) + paymentsTotal;
      return { rows, payments, totalDue, totalAdvance, avgRate, avgShortagePct, totalSale, amountPaid };
    },
    [orders, customers, birdTypeLabel]
  );

  const value = {
    isOnline,
    forceUpdate,
    subscription,
    isReadOnly,
    isTrader,
    supportContact,
    birdTypes,
    birdTypeLabel,
    subscriptionWarningSeen,
    subscriptionChecked,
    dismissSubscriptionWarning,
    appLockEnabled,
    setAppLockEnabled,
    appLockAvailable,
    locked,
    unlock,
    pendingCount,
    lastSyncedAt,
    syncing,
    syncNow,
    staffVisibility,
    updateStaffVisibility,
    updateBirdTypes,
    autoAdvanceMinutes,
    updateAutoAdvanceMinutes,
    farmers,
    customers,
    staff,
    orders,
    traderAccount,
    traderId,
    session,
    language,
    setLanguage,
    t,
    signupTrader,
    login,
    logout,
    addFarmer,
    updateFarmer,
    archiveFarmer,
    addFarmerPayment,
    addCustomer,
    updateCustomer,
    archiveCustomer,
    addCustomerPayment,
    attachPaymentPhoto,
    updatePaymentEntry,
    deletePaymentEntry,
    addStaff,
    updateStaff,
    toggleStaffActive,
    addStaffEarning,
    deleteStaffEarning,
    addStaffPayment,
    deleteStaffPayment,
    staffLedger,
    addOrder,
    updateOrder,
    setOrderStatus,
    archiveOrder,
    updateVehicle,
    addWeighing,
    removeWeighing,
    attachDharaPhoto,
    retryDharaPhoto,
    removeDharaPhoto,
    addExpense,
    removeExpense,
    addSubParty,
    updateSubParty,
    removeSubParty,
    lineTotals,
    subFarmerTotals,
    orderTotals,
    overallSummary,
    farmerLedger,
    customerLedger,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
