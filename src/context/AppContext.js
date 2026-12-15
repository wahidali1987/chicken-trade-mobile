import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import * as Crypto from 'expo-crypto';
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
} from '../db/localDb';
import { supabase } from '../supabase/client';
import { signUpTrader, loginWithMobile, logoutAuth, getActiveSession } from '../supabase/auth';
import { runSync } from '../offline/sync';
import { useNetStatus } from '../offline/useNetStatus';
import { translate, DEFAULT_LANGUAGE } from '../i18n/i18n';

const LANGUAGE_CONFIG_KEY = 'app_language';
const SESSION_CONFIG_KEY = 'cached_session';
const LAST_SYNCED_CONFIG_KEY = 'last_synced_at';

const AppContext = createContext(null);

export const STATUS_FLOW = ['new', 'loading', 'transit', 'delivered', 'settled'];

function loadCachedSession() {
  const raw = getConfig(SESSION_CONFIG_KEY);
  return raw ? JSON.parse(raw) : null;
}

function saveCachedSession(session, traderAccount, traderId) {
  setConfig(SESSION_CONFIG_KEY, JSON.stringify({ session, traderAccount, traderId }));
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
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    const raw = getConfig(LAST_SYNCED_CONFIG_KEY);
    return raw ? Number(raw) : null;
  });
  const [syncing, setSyncing] = useState(false);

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

  // Best-effort background sync — never blocks the UI, never throws
  // into the caller. Skipped outright when offline.
  const backgroundSync = useCallback(
    async (id) => {
      if (!isOnlineRef.current || !id) return;
      try {
        await runSync(id);
        reloadFromLocal();
        markSynced();
      } catch {
        // Stays queued locally; the next successful sync will retry it.
      }
    },
    [reloadFromLocal, markSynced]
  );

  // Whenever we come back online with an active session, push whatever
  // queued up while offline and pull the latest.
  useEffect(() => {
    if (isOnline && session && traderId) {
      backgroundSync(traderId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const res = await signUpTrader(name, mobile, password);
    if (!res.ok) return res;
    const { data } = await supabase.auth.getSession();
    const id = data.session.user.id;
    setTraderAccount({ name, mobile });
    setTraderId(id);
    setSession({ role: 'trader' });
    saveCachedSession({ role: 'trader' }, { name, mobile }, id);
    return { ok: true };
  }, []);

  const login = useCallback(async (mobile, password) => {
    const res = await loginWithMobile(mobile, password);
    if (!res.ok) return res;
    if (res.role === 'trader') {
      setTraderAccount(res.traderAccount);
      const { data } = await supabase.auth.getSession();
      const id = data.session.user.id;
      setTraderId(id);
      setSession({ role: 'trader' });
      saveCachedSession({ role: 'trader' }, res.traderAccount, id);
      await runSync(id);
    } else {
      const { data: staffRow } = await supabase.from('staff').select('trader_id').eq('id', res.staffId).single();
      setTraderId(staffRow.trader_id);
      setSession({ role: 'staff', staffId: res.staffId });
      saveCachedSession({ role: 'staff', staffId: res.staffId }, null, staffRow.trader_id);
      await runSync(staffRow.trader_id);
    }
    reloadFromLocal();
    markSynced();
    return { ok: true };
  }, [reloadFromLocal, markSynced]);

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
    setPendingCount(0);
  }, []);

  const newId = () => Crypto.randomUUID();

  const addFarmer = useCallback(
    (farmer) => {
      const id = newId();
      const full = { id, mobile: '', area: '', district: '', state: '', pincode: '', ...farmer };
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

  const addCustomer = useCallback(
    (customer) => {
      const id = newId();
      const full = { id, mobile: '', address: '', district: '', state: '', pincode: '', ...customer };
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
    if (error || data?.error) {
      throw new Error(data?.error || error.message);
    }
    const created = { id: data.staff.id, name: data.staff.name, mobile: data.staff.mobile, role: data.staff.role, active: true };
    localUpsertStaff(created);
    setStaff((prev) => [...prev, created]);
    return created.id;
  }, []);

  const updateStaff = useCallback(
    (id, patch) => {
      localUpdateStaff(id, patch);
      setStaff((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
      setPendingCount(getPendingCount());
      backgroundSync(traderId);
    },
    [traderId, backgroundSync]
  );

  const toggleStaffActive = useCallback(
    (id) => {
      const target = staff.find((s) => s.id === id);
      if (!target) return;
      updateStaff(id, { active: target.active === false });
    },
    [staff, updateStaff]
  );

  const addOrder = useCallback(
    (order) => {
      const id = newId();
      const newOrder = {
        id,
        date: new Date().toISOString().slice(0, 10),
        status: 'new',
        farmerLines: [],
        customerLines: [],
        vehicle: { vehicleNumber: '', ratePerKm: 0, startKm: 0, endKm: 0, totalKm: 0 },
        staffIds: [],
        expenses: [],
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

  const updateOrder = useCallback(
    (orderId, updater) => {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const next = { ...o, ...updater(o) };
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
        line.weighings = [...line.weighings, weighing];
        lines[lineIndex] = line;
        return { [key]: lines };
      });
    },
    [updateOrder]
  );

  const removeWeighing = useCallback(
    (orderId, side, lineIndex, weighingIndex) => {
      updateOrder(orderId, (o) => {
        const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
        const lines = [...o[key]];
        const line = { ...lines[lineIndex] };
        line.weighings = line.weighings.filter((_, i) => i !== weighingIndex);
        lines[lineIndex] = line;
        return { [key]: lines };
      });
    },
    [updateOrder]
  );

  const addExpense = useCallback(
    (orderId, expense) => {
      updateOrder(orderId, (o) => ({ expenses: [...o.expenses, expense] }));
    },
    [updateOrder]
  );

  const removeExpense = useCallback(
    (orderId, expenseIndex) => {
      updateOrder(orderId, (o) => ({
        expenses: o.expenses.filter((_, i) => i !== expenseIndex),
      }));
    },
    [updateOrder]
  );

  // ---- calculation helpers ----
  const lineTotals = (line) => {
    const pieces = line.weighings.reduce((s, w) => s + Number(w.pieces || 0), 0);
    const weightKg = line.weighings.reduce((s, w) => s + Number(w.weightKg || 0), 0);
    const quantity = line.rateUnit === 'piece' ? pieces : weightKg;
    const amount = quantity * Number(line.rate || 0);
    const avgWeight = pieces > 0 ? weightKg / pieces : 0;
    const due = amount - Number(line.paidAmount || 0);
    return { pieces, weightKg, amount, avgWeight, due };
  };

  const orderTotals = (order) => {
    const farmerTotals = order.farmerLines.map(lineTotals);
    const customerTotals = order.customerLines.map(lineTotals);

    const pickupWeight = farmerTotals.reduce((s, t) => s + t.weightKg, 0);
    const deliveryWeight = customerTotals.reduce((s, t) => s + t.weightKg, 0);
    const purchaseCost = farmerTotals.reduce((s, t) => s + t.amount, 0);
    const saleRevenue = customerTotals.reduce((s, t) => s + t.amount, 0);
    const customerDue = customerTotals.reduce((s, t) => s + t.due, 0);
    const farmerDue = farmerTotals.reduce((s, t) => s + t.due, 0);

    const vehicleCost = Number(order.vehicle.ratePerKm || 0) * Number(order.vehicle.totalKm || 0);
    const expenseTotal = order.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

    const shortageKg = pickupWeight - deliveryWeight;
    const shortagePct = pickupWeight > 0 ? (shortageKg / pickupWeight) * 100 : 0;
    const avgRate = pickupWeight > 0 ? purchaseCost / pickupWeight : 0;
    const shortageValue = shortageKg * avgRate;

    const grossProfit = saleRevenue - purchaseCost;
    const netProfit = grossProfit - vehicleCost - expenseTotal;

    return {
      farmerTotals,
      customerTotals,
      pickupWeight,
      deliveryWeight,
      purchaseCost,
      saleRevenue,
      customerDue,
      farmerDue,
      vehicleCost,
      expenseTotal,
      shortageKg,
      shortagePct,
      shortageValue,
      grossProfit,
      netProfit,
    };
  };

  const overallSummary = (dateFrom, dateTo) => {
    const filtered = orders.filter((o) => {
      if (dateFrom && o.date < dateFrom) return false;
      if (dateTo && o.date > dateTo) return false;
      return true;
    });
    const totals = filtered.map(orderTotals);
    const sum = (key) => totals.reduce((s, t) => s + t[key], 0);
    return {
      orderCount: filtered.length,
      pickupWeight: sum('pickupWeight'),
      deliveryWeight: sum('deliveryWeight'),
      purchaseCost: sum('purchaseCost'),
      saleRevenue: sum('saleRevenue'),
      customerDue: sum('customerDue'),
      farmerDue: sum('farmerDue'),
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
        o.farmerLines.forEach((line) => {
          if (line.farmerId !== farmerId) return;
          const lt = lineTotals(line);
          const ot = orderTotals(o);
          rows.push({
            orderId: o.id,
            date: o.date,
            rate: line.rate,
            pieces: lt.pieces,
            weightKg: lt.weightKg,
            amount: lt.amount,
            due: lt.due,
            shortageKg: ot.shortageKg,
            shortagePct: ot.shortagePct,
            expenseTotal: ot.expenseTotal,
            staffIds: o.staffIds,
          });
        });
      });
      const totalDue = rows.reduce((s, r) => s + r.due, 0);
      const avgRate = rows.length ? rows.reduce((s, r) => s + r.rate, 0) / rows.length : 0;
      const avgShortagePct = rows.length
        ? rows.reduce((s, r) => s + r.shortagePct, 0) / rows.length
        : 0;
      return { rows, totalDue, avgRate, avgShortagePct };
    },
    [orders]
  );

  const customerLedger = useCallback(
    (customerId) => {
      const rows = [];
      orders.forEach((o) => {
        o.customerLines.forEach((line) => {
          if (line.customerId !== customerId) return;
          const lt = lineTotals(line);
          const ot = orderTotals(o);
          rows.push({
            orderId: o.id,
            date: o.date,
            rate: line.rate,
            pieces: lt.pieces,
            weightKg: lt.weightKg,
            amount: lt.amount,
            due: lt.due,
            shortageKg: ot.shortageKg,
            shortagePct: ot.shortagePct,
            expenseTotal: ot.expenseTotal,
            staffIds: o.staffIds,
          });
        });
      });
      const totalDue = rows.reduce((s, r) => s + r.due, 0);
      const avgRate = rows.length ? rows.reduce((s, r) => s + r.rate, 0) / rows.length : 0;
      const avgShortagePct = rows.length
        ? rows.reduce((s, r) => s + r.shortagePct, 0) / rows.length
        : 0;
      return { rows, totalDue, avgRate, avgShortagePct };
    },
    [orders]
  );

  const value = {
    isOnline,
    pendingCount,
    lastSyncedAt,
    syncing,
    syncNow,
    farmers,
    customers,
    staff,
    orders,
    traderAccount,
    session,
    language,
    setLanguage,
    t,
    signupTrader,
    login,
    logout,
    addFarmer,
    updateFarmer,
    addCustomer,
    updateCustomer,
    addStaff,
    updateStaff,
    toggleStaffActive,
    addOrder,
    updateOrder,
    setOrderStatus,
    updateVehicle,
    addWeighing,
    removeWeighing,
    addExpense,
    removeExpense,
    lineTotals,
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
