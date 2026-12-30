import React, { useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal, Image, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ChoiceChips, StatBox, Pill, DateField, PdfExportRow, DharaPhotoField, CallButton } from '../components/UI';
import { colors, spacing, radius, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';
import { shortOrderId } from '../utils/format';
import { generateLedgerPdf } from '../utils/orderPdf';
import { pickDharaPhoto } from '../utils/photoPicker';

const SORT_OPTIONS = ['Date', 'Cost', 'Shortage', 'Due'];

// "Round-off" is a non-cash payment mode — used when a customer/farmer
// doesn't pay a small leftover amount (e.g. ₹200-300) and the trader just
// wants to write it off instead of carrying it as a lingering due/advance.
// It still reduces due the same way a real payment does, but is labelled
// and coloured distinctly everywhere so it never looks like actual cash
// changed hands.
function paymentModeLabel(mode, t) {
  if (mode === 'roundoff') return t('paymentMode_roundoff');
  if (!mode) return 'Cash';
  return mode[0].toUpperCase() + mode.slice(1);
}

// One combined "YYYY-MM-DD HH:MM:SS" string, built from the SAME two
// inputs the sort order uses (the entered `date` + the time-of-day from
// `createdAt`) — shown exactly as-is everywhere, so there's never a case
// where what's displayed and what's sorted on can disagree. No createdAt
// (older, pre-time-tracking record) just shows 00:00:00.
function formatEventDateTime(date, createdAt) {
  const pad = (n) => String(n).padStart(2, '0');
  if (!createdAt) return `${date} 00:00:00`;
  const c = new Date(createdAt);
  return `${date} ${pad(c.getHours())}:${pad(c.getMinutes())}:${pad(c.getSeconds())}`;
}

// Shared "last 10 orders + sort" history screen for both a farmer and a
// customer (Section 9 of the spec) — same UI pattern either side, just
// pointed at a different ledger and master record.
export default function PartyHistoryScreen({ route, navigation }) {
  const { type, id } = route.params; // type: 'farmer' | 'customer'
  const {
    farmers,
    customers,
    staff,
    farmerLedger,
    customerLedger,
    updateFarmer,
    updateCustomer,
    addFarmerPayment,
    addCustomerPayment,
    attachPaymentPhoto,
    updatePaymentEntry,
    deletePaymentEntry,
    t,
  } = useApp();

  const isFarmer = type === 'farmer';
  const party = (isFarmer ? farmers : customers).find((p) => p.id === id);
  const ledger = isFarmer ? farmerLedger(id) : customerLedger(id);

  const [sortBy, setSortBy] = useState('Date');
  const [sortDesc, setSortDesc] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const todayIso = () => new Date().toISOString().slice(0, 10);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [paymentPayeeName, setPaymentPayeeName] = useState('');
  const [paymentMode, setPaymentMode] = useState('cash');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentPhotoUri, setPaymentPhotoUri] = useState(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [viewingPhotoUri, setViewingPhotoUri] = useState(null);
  // Payment card sits a few cards down, so opening the keyboard on its
  // Amount field (adjustResize shrinks the window but never auto-scrolls)
  // can leave the field hidden behind it — scroll the card to the top of
  // the viewport ourselves so it stays clear of the keyboard.
  const scrollRef = useRef(null);
  const paymentCardYRef = useRef(0);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(party?.name || '');
  const [mobile, setMobile] = useState(party?.mobile || '');
  const [extra, setExtra] = useState((isFarmer ? party?.area : party?.address) || '');
  const [state, setState] = useState(party?.state || '');
  const [district, setDistrict] = useState(party?.district || '');
  const [pincode, setPincode] = useState(party?.pincode || '');

  const staffNames = (ids) =>
    (ids || []).map((sid) => staff.find((s) => s.id === sid)?.name).filter(Boolean).join(', ');

  // "Date" is the combined, chronological view (orders + payments
  // interleaved, same as the PDF ledger's single "History" table) — the
  // other sort keys (Cost/Shortage/Due) only make sense for orders, so
  // those keep the orders-only list they always had.
  // The calendar day always comes from the entered `date` field — that's
  // the actual business date and must never move. Only the time-of-day
  // (hour/minute/second) layered on top comes from `createdAt`, and only
  // from createdAt, never `updatedAt` — editing a record later (which
  // bumps updatedAt to "right now") must not make an old entry jump to
  // the top as if it just happened today.
  const eventTimestamp = (date, record) => {
    const day = Date.parse(date) || 0;
    if (!record.createdAt) return day;
    const c = new Date(record.createdAt);
    const timeOfDayMs = ((c.getHours() * 60 + c.getMinutes()) * 60 + c.getSeconds()) * 1000;
    return day + timeOfDayMs;
  };

  // Comparator for the combined (orders + payments) timeline specifically.
  // Same day, both sides have a real recorded time → trust the times. But
  // once either side is missing one (most pre-this-feature records are),
  // comparing "has a time" against "doesn't" is meaningless — e.g. a
  // payment timestamped 2:23pm tells us nothing about whether an untimed
  // order that same day happened before or after it. So the fallback is a
  // fixed, predictable convention instead of a guess: same day, orders
  // always before payments (matching the PDF ledger's own convention),
  // and original array order among same-type ties.
  const compareEvents = (a, b) => {
    const dayA = Date.parse(a.date) || 0;
    const dayB = Date.parse(b.date) || 0;
    if (dayA !== dayB) return dayA - dayB;
    const timeOfDay = (ms) => {
      const c = new Date(ms);
      return ((c.getHours() * 60 + c.getMinutes()) * 60 + c.getSeconds()) * 1000;
    };
    const timeA = a.record.createdAt ? timeOfDay(a.record.createdAt) : null;
    const timeB = b.record.createdAt ? timeOfDay(b.record.createdAt) : null;
    if (timeA != null && timeB != null) return timeA - timeB;
    const rankA = a.type === 'order' ? 0 : 1;
    const rankB = b.type === 'order' ? 0 : 1;
    return rankA - rankB;
  };

  const sortedRows = useMemo(() => {
    const rows = [...ledger.rows].sort((a, b) => eventTimestamp(b.date, b) - eventTimestamp(a.date, a));
    const last10 = showAll ? rows : rows.slice(0, 10);
    const key = { Cost: 'amount', Shortage: 'shortagePct', Due: 'due' }[sortBy];
    if (!key) return last10;
    return [...last10].sort((a, b) => {
      if (a[key] < b[key]) return sortDesc ? 1 : -1;
      if (a[key] > b[key]) return sortDesc ? -1 : 1;
      return 0;
    });
  }, [ledger.rows, sortBy, sortDesc, showAll]);
  // Running due/advance after each event, same formula as the PDF ledger's
  // "History" table: walk chronologically (oldest first) regardless of how
  // the list is actually displayed, adding each order's own due and
  // subtracting each payment's amount — then flip to display order after,
  // so the balance shown next to any row is always "as of that moment",
  // not recomputed from just the visible slice.
  const combinedEvents = useMemo(() => {
    const orderEvents = ledger.rows.map((r) => ({ type: 'order', date: r.date, record: r, row: r }));
    const paymentEvents = ledger.payments.map((p) => ({ type: 'payment', date: p.date, record: p, payment: p }));
    const chronological = [...orderEvents, ...paymentEvents].sort(compareEvents);
    let runningDue = 0;
    const withBalance = chronological.map((e) => {
      runningDue += e.type === 'order' ? e.row.due : -Number(e.payment.amount || 0);
      return { ...e, balanceAfter: runningDue };
    });
    const ordered = sortDesc ? [...withBalance].reverse() : withBalance;
    return showAll ? ordered : ordered.slice(0, 10);
  }, [ledger.rows, ledger.payments, sortDesc, showAll]);

  if (!party) return null;

  const saveDetails = () => {
    const patch = isFarmer
      ? { name, mobile, area: extra, district, state, pincode }
      : { name, mobile, address: extra, district, state, pincode };
    if (isFarmer) updateFarmer(id, patch);
    else updateCustomer(id, patch);
    setEditing(false);
  };

  const resetPaymentForm = () => {
    setPaymentAmount('');
    setPaymentDate(todayIso());
    setPaymentPayeeName('');
    setPaymentMode('cash');
    setPaymentNote('');
    setPaymentPhotoUri(null);
    setPhotoChanged(false);
    setEditingPaymentId(null);
    setPaymentOpen(false);
  };

  const scrollToPaymentCard = () => {
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: paymentCardYRef.current, animated: true }));
  };

  const openAddPayment = () => {
    setPaymentDate(todayIso());
    setPaymentAmount('');
    setPaymentPayeeName('');
    setPaymentMode('cash');
    setPaymentNote('');
    setPaymentPhotoUri(null);
    setPhotoChanged(false);
    setEditingPaymentId(null);
    setPaymentOpen(true);
    scrollToPaymentCard();
  };

  const openEditPayment = (p) => {
    setPaymentDate(p.date);
    setPaymentAmount(String(p.amount));
    setPaymentPayeeName(p.payeeName || '');
    setPaymentMode(p.paymentMode || 'cash');
    setPaymentNote(p.note || '');
    setPaymentPhotoUri(p.photoUri || null);
    setPhotoChanged(false);
    setEditingPaymentId(p.id);
    setPaymentOpen(true);
    scrollToPaymentCard();
  };

  const deletePayment = (p) => {
    Alert.alert(
      t('payment_deleteConfirmTitle'),
      `₹${Number(p.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('payment_deleteConfirmBody')}`,
      [
        { text: t('btn_cancel'), style: 'cancel' },
        {
          text: t('btn_remove'),
          style: 'destructive',
          onPress: () => deletePaymentEntry(type, id, p.id),
        },
      ]
    );
  };

  const savePayment = () => {
    const amount = Number(paymentAmount || 0);
    if (!amount || !paymentDate) return;
    const payeeName = paymentPayeeName.trim();
    const note = paymentNote.trim();

    if (editingPaymentId) {
      updatePaymentEntry(type, id, editingPaymentId, { date: paymentDate, amount, payeeName, paymentMode, note });
      if (photoChanged && paymentPhotoUri) {
        attachPaymentPhoto(type, id, editingPaymentId, paymentPhotoUri);
      }
    } else {
      const paymentId = isFarmer
        ? addFarmerPayment(id, { date: paymentDate, amount, payeeName, paymentMode, note })
        : addCustomerPayment(id, { date: paymentDate, amount, payeeName, paymentMode, note });
      if (photoChanged && paymentPhotoUri) {
        attachPaymentPhoto(type, id, paymentId, paymentPhotoUri);
      }
    }
    resetPaymentForm();
  };

  // Same running-balance formula as the PDF ledger: positive = due,
  // negative = advance (already paid more than owed so far).
  const balancePill = (balanceAfter) => {
    if (balanceAfter == null) return null;
    return balanceAfter > 0 ? (
      <Pill text={`${t('label_dueSoFar')} ₹${balanceAfter.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="danger" />
    ) : balanceAfter < 0 ? (
      <Pill text={`${t('field_totalAdvance')} ₹${(-balanceAfter).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="success" />
    ) : (
      <Pill text={`${t('label_clear')} ₹0`} tone="success" />
    );
  };

  const renderOrderRow = (r, balanceAfter) => {
    const paid = r.amount - r.due;
    const isPieceRate = r.rateUnit === 'piece';
    return (
      <TouchableOpacity
        key={`order-${r.orderId}`}
        style={styles.rowCard}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('OrderDetail', { orderId: r.orderId })}
      >
        <View style={styles.rowBetween}>
          <Text style={[type.small, { fontWeight: '600' }]}>
            {`#${shortOrderId(r.orderId)}`} ·{' '}
            <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatEventDateTime(r.date, r.createdAt)}</Text>
          </Text>
          <Text style={styles.amountText}>{'₹'}{r.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
        </View>

        {r.groups && r.groups.length > 1 ? (
          <>
            {r.groups.map((g, i) => {
              const sameAsParty = g.label && g.label.trim().toLowerCase() === party.name.trim().toLowerCase();
              const shownLabel = sameAsParty ? null : g.label;
              return (
                <React.Fragment key={i}>
                  <Text style={{ fontSize: 11, marginTop: 2, color: colors.textSecondary }}>
                    {`${[shownLabel, g.birdType || null].filter(Boolean).join(' · ')}${shownLabel || g.birdType ? ': ' : ''}${g.pieces} pc${!isPieceRate || g.weightKg > 0 ? ` · ${Number(g.weightKg || 0).toFixed(3)} kg` : ''} × ₹${Number(g.rate || 0).toFixed(2)} = ₹${g.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </Text>
                  {(g.weakBatches || []).map((wb, wi) => (
                    <Text key={wi} style={{ fontSize: 11, marginTop: 1, marginLeft: spacing.sm, color: colors.textMuted, fontStyle: 'italic' }}>
                      {`↳ Lame bird${g.weakBatches.length > 1 ? ` #${wi + 1}` : ''}: ${wb.pieces} pc${!isPieceRate || wb.weightKg > 0 ? ` · ${Number(wb.weightKg || 0).toFixed(3)} kg` : ''} × ₹${Number(wb.rate || 0).toFixed(2)} = ₹${wb.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  ))}
                </React.Fragment>
              );
            })}
            {(r.weakBatches || []).map((wb, wi) => (
              <Text key={`line-weak-${wi}`} style={{ fontSize: 11, marginTop: 1, marginLeft: spacing.sm, color: colors.textMuted, fontStyle: 'italic' }}>
                {`↳ Lame bird${r.weakBatches.length > 1 ? ` #${wi + 1}` : ''}: ${wb.pieces} pc${!isPieceRate || wb.weightKg > 0 ? ` · ${Number(wb.weightKg || 0).toFixed(3)} kg` : ''} × ₹${Number(wb.rate || 0).toFixed(2)} = ₹${wb.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </Text>
            ))}
            <Text style={{ fontSize: 11, marginTop: 4, fontWeight: '700', color: colors.text }}>
              {`Gross Total: ${r.pieces} pc${!isPieceRate || r.weightKg > 0 ? ` · ${Number(r.weightKg || 0).toFixed(3)} kg` : ''} = ₹${r.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </Text>
          </>
        ) : (
          <>
            {/* rate/pieces here are the FRESH portion only — a lame/weak
                batch is priced at its own rate, shown as its own line
                below, so this one line's numbers still multiply out to
                its own amount. */}
            <Text style={[type.small, { marginTop: 2, color: colors.textSecondary }]}>
              {isPieceRate
                ? `${r.normalQuantity} pc × ₹${Number(r.rate || 0).toFixed(2)}/piece = ₹${r.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : `${r.pieces} pc · ${Number(r.normalQuantity || 0).toFixed(3)} kg × ₹${Number(r.rate || 0).toFixed(2)}/kg = ₹${r.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </Text>
            {(r.weakBatches || []).map((wb, wi) => (
              <Text key={wi} style={{ fontSize: 11, marginTop: 1, color: colors.textMuted, fontStyle: 'italic' }}>
                {`↳ Lame bird${r.weakBatches.length > 1 ? ` #${wi + 1}` : ''}: ${wb.pieces} pc${!isPieceRate || wb.weightKg > 0 ? ` · ${Number(wb.weightKg || 0).toFixed(3)} kg` : ''} × ₹${Number(wb.rate || 0).toFixed(2)} = ₹${wb.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </Text>
            ))}
          </>
        )}

        <View style={styles.pillRow}>
          <Pill text={`Paid ₹${paid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="success" />
          {r.due > 0 ? <Pill text={`Due ₹${r.due.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="danger" /> : null}
          <Pill
            text={`Shortage ${r.shortagePct.toFixed(1)}%`}
            tone={r.shortagePct > 5 ? 'warning' : 'default'}
          />
          {balancePill(balanceAfter)}
        </View>

        {r.expenseTotal > 0 || r.staffIds?.length ? (
          <Text style={[type.small, { marginTop: spacing.xs, color: colors.textMuted }]}>
            {r.expenseTotal > 0 ? `Kharcha ₹${Number(r.expenseTotal || 0).toFixed(2)}` : ''}
            {r.expenseTotal > 0 && r.staffIds?.length ? '  ·  ' : ''}
            {r.staffIds?.length ? `Staff: ${staffNames(r.staffIds)}` : ''}
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  };

  const renderPaymentRow = (p, balanceAfter) => {
    const isRoundoff = p.paymentMode === 'roundoff';
    return (
    <View
      key={`payment-${p.id}`}
      style={[
        styles.rowCard,
        isRoundoff
          ? { backgroundColor: colors.warningBg, borderColor: colors.warning }
          : { backgroundColor: colors.successBg, borderColor: colors.success },
      ]}
    >
      <View style={[styles.rowBetween, { alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[type.small, { fontWeight: '600' }]}>
            {isRoundoff ? '✂️ Round-off' : '💰 Payment'} ·{' '}
            <Text style={{ color: colors.accent, fontWeight: '700' }}>{formatEventDateTime(p.date, p.createdAt)}</Text>
            {p.updatedAt && p.updatedAt !== p.createdAt ? (
              <Text style={{ color: colors.textMuted, fontWeight: '400' }}>{' (edited)'}</Text>
            ) : null}
          </Text>
          {p.payeeName || p.paymentMode ? (
            <Text style={[type.small, { color: colors.textMuted, marginTop: 2 }]}>
              {[p.payeeName, p.paymentMode ? paymentModeLabel(p.paymentMode, t) : null].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {p.note ? (
            <Text style={[type.small, { color: colors.textMuted, fontStyle: 'italic', marginTop: 2 }]}>
              {p.note}
            </Text>
          ) : null}
          {p.photoUri ? (
            <TouchableOpacity onPress={() => setViewingPhotoUri(p.photoUri)}>
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: 2 }}>
                {'📷 Dekhein'}
              </Text>
            </TouchableOpacity>
          ) : null}
          {balanceAfter != null ? <View style={{ marginTop: spacing.xs }}>{balancePill(balanceAfter)}</View> : null}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: isRoundoff ? colors.warning : colors.success }}>
            {`₹${Number(p.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: 2 }}>
            <TouchableOpacity onPress={() => openEditPayment(p)}>
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '600' }}>{t('btn_edit')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => deletePayment(p)}>
              <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '600' }}>{t('btn_remove')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={type.h1}>{party.name}</Text>

        <Card>
          {!editing ? (
            <>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 13, color: colors.textSecondary }}>{t('field_mobile')}</Text>
                {party.mobile ? <CallButton phone={party.mobile} /> : <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{'—'}</Text>}
              </View>
              <Row label={isFarmer ? t('field_area') : t('field_address')} value={(isFarmer ? party.area : party.address) || '—'} />
              <Row label={t('field_district')} value={party.district || '—'} />
              <Row label={t('field_state')} value={party.state || '—'} />
              <Row label={t('field_pincode')} value={party.pincode || '—'} />
              <TouchableOpacity onPress={() => setEditing(true)} style={{ marginTop: spacing.sm }}>
                <Text style={styles.editLink}>{t('partyHistory_edit')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
              <LabeledInput label={t('field_mobile')} value={mobile} onChangeText={setMobile} keyboardType="numeric" />
              <LabeledInput
                label={isFarmer ? t('field_area') : t('field_address')}
                value={extra}
                onChangeText={setExtra}
                placeholder="City/village"
              />
              <SelectDropdown
                label={t('field_state')}
                value={state}
                options={INDIAN_STATES}
                onChange={(v) => {
                  setState(v);
                  setDistrict('');
                }}
              />
              <SelectDropdown
                label={t('field_district')}
                value={district}
                options={DISTRICTS_BY_STATE[state] || []}
                onChange={setDistrict}
                placeholder={state ? 'Select karein' : 'Pehle state select karein'}
              />
              <LabeledInput label={t('field_pincode')} value={pincode} onChangeText={setPincode} keyboardType="numeric" />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton title={t('btn_save')} onPress={saveDetails} />
                </View>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setEditing(false)}
                >
                  <Text style={{ color: colors.textSecondary }}>{t('btn_cancel')}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox
            label={ledger.totalAdvance > 0 ? t('field_totalAdvance') : t('field_totalDue')}
            value={`₹${(ledger.totalAdvance > 0 ? ledger.totalAdvance : ledger.totalDue).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            valueColor={ledger.totalAdvance > 0 ? colors.success : ledger.totalDue > 0 ? colors.danger : colors.success}
          />
          <StatBox
            label={isFarmer ? t('field_totalPurchase') : t('field_totalSale')}
            value={`₹${ledger.totalSale.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          />
          <StatBox label={t('field_amountPaid')} value={`₹${ledger.amountPaid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
        </View>

        <PdfExportRow
          buildParams={() => ({ party, type, ledger })}
          generateFn={generateLedgerPdf}
        />

        <Card onLayout={(e) => { paymentCardYRef.current = e.nativeEvent.layout.y; }}>
          <View style={styles.rowBetween}>
            <Text style={type.h2}>Payment</Text>
            {!paymentOpen ? (
              <TouchableOpacity onPress={openAddPayment}>
                <Text style={styles.editLink}>{'+ Payment add karein'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {paymentOpen ? (
            <View style={{ marginTop: spacing.sm }}>
              <DateField label="Date" value={paymentDate} onChange={setPaymentDate} />
              <LabeledInput
                label="Amount"
                value={paymentAmount}
                onChangeText={setPaymentAmount}
                keyboardType="numeric"
              />
              <LabeledInput
                label={t('field_payeeName')}
                value={paymentPayeeName}
                onChangeText={setPaymentPayeeName}
              />
              <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('field_paymentMode')}</Text>
              <ChoiceChips
                options={['Cash', 'Online', 'Cheque', t('paymentMode_roundoff')]}
                value={paymentModeLabel(paymentMode, t)}
                onChange={(v) => setPaymentMode(v === t('paymentMode_roundoff') ? 'roundoff' : v.toLowerCase())}
              />
              {paymentMode === 'roundoff' ? (
                <Text style={[type.small, { color: colors.warning, marginTop: 4 }]}>
                  {t('paymentMode_roundoffHint')}
                </Text>
              ) : null}
              <View style={{ marginTop: spacing.sm }}>
                <LabeledInput
                  label={t('field_paymentNote')}
                  value={paymentNote}
                  onChangeText={setPaymentNote}
                  placeholder={t('field_paymentNoteHint')}
                />
              </View>
              <View style={{ height: spacing.sm }} />
              <DharaPhotoField
                label={t('field_paymentPhoto')}
                uri={paymentPhotoUri}
                uploaded
                onPick={() =>
                  pickDharaPhoto((uri) => {
                    setPaymentPhotoUri(uri);
                    setPhotoChanged(true);
                  }, t('field_paymentPhoto'))
                }
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton title={t('btn_save')} onPress={savePayment} />
                </View>
                <TouchableOpacity style={styles.cancelBtn} onPress={resetPaymentForm}>
                  <Text style={{ color: colors.textSecondary }}>{t('btn_cancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </Card>

        <Modal
          visible={!!viewingPhotoUri}
          animationType="fade"
          transparent
          onRequestClose={() => setViewingPhotoUri(null)}
        >
          <View style={styles.photoViewerBackdrop}>
            <TouchableOpacity
              style={styles.photoViewerClose}
              onPress={() => setViewingPhotoUri(null)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{'✕'}</Text>
            </TouchableOpacity>
            {viewingPhotoUri ? (
              <Image source={{ uri: viewingPhotoUri }} style={styles.photoViewerImage} resizeMode="contain" />
            ) : null}
          </View>
        </Modal>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>
            {showAll ? 'Poori history' : 'Pichle 10'}
          </Text>
          <ChoiceChips options={SORT_OPTIONS} value={sortBy} onChange={setSortBy} />
          <TouchableOpacity
            onPress={() => setSortDesc((d) => !d)}
            style={{ alignSelf: 'flex-start', marginTop: spacing.xs }}
          >
            <Text style={styles.sortDirection}>
              {sortDesc ? 'Zyada se kam ↓' : 'Kam se zyada ↑'}
            </Text>
          </TouchableOpacity>

          <View style={{ marginTop: spacing.sm }}>
            {sortBy === 'Date' ? (
              combinedEvents.length === 0 ? (
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>Koi record nahi mila.</Text>
              ) : (
                combinedEvents.map((e) =>
                  e.type === 'order' ? renderOrderRow(e.row, e.balanceAfter) : renderPaymentRow(e.payment, e.balanceAfter)
                )
              )
            ) : sortedRows.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>Koi order nahi mila.</Text>
            ) : (
              sortedRows.map((r) => renderOrderRow(r))
            )}
          </View>

          {!showAll && (sortBy === 'Date' ? ledger.rows.length + ledger.payments.length : ledger.rows.length) > 10 ? (
            <TouchableOpacity onPress={() => setShowAll(true)} style={{ marginTop: spacing.sm }}>
              <Text style={styles.editLink}>
                Poori history dekhein ({sortBy === 'Date' ? ledger.rows.length + ledger.payments.length : ledger.rows.length})
              </Text>
            </TouchableOpacity>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={{ fontSize: 13, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  editLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  cancelBtn: { justifyContent: 'center', paddingHorizontal: spacing.md },
  sortDirection: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  rowCard: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  amountText: { fontSize: 15, fontWeight: '700', color: colors.text },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  photoViewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoViewerImage: { width: '100%', height: '80%' },
  photoViewerClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
