import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp, STATUS_FLOW } from '../context/AppContext';
import { Card, Pill, PrimaryButton, PdfExportRow } from '../components/UI';
import { colors, spacing, radius, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';
import { generateOrderSummaryPdf } from '../utils/orderPdf';
import { PartyPicker, farmerDetail, customerDetail } from './NewOrderScreen';

// Same party-picker used by New/Edit Order — search, checklist, rate/unit/
// expected weight, sub-parties, "+ add new" — just in a modal here instead
// of a whole separate screen, for adding one more farmer/customer to an
// order that's already underway. Re-seeded from the order's current lines
// every time it's opened, so a previous half-finished open never lingers.
function AddPartyModal({ visible, onClose, order, side }) {
  const { farmers, customers, addFarmer, addCustomer, updateOrder, farmerLedger, customerLedger, birdTypes, t } = useApp();
  const items = side === 'farmer' ? farmers.filter((f) => !f.archived) : customers.filter((c) => !c.archived);
  const existingLines = side === 'farmer' ? order.farmerLines : order.customerLines;
  const idKey = side === 'farmer' ? 'farmerId' : 'customerId';

  const [ids, setIds] = useState(() => existingLines.map((l) => l[idKey]));
  const [units, setUnits] = useState(() => Object.fromEntries(existingLines.map((l) => [l[idKey], l.rateUnit])));
  const [rates, setRates] = useState(() => Object.fromEntries(existingLines.map((l) => [l[idKey], String(l.rate)])));
  const [expected, setExpected] = useState(() =>
    Object.fromEntries(existingLines.map((l) => [l[idKey], l.expectedWeightKg ? String(l.expectedWeightKg) : '']))
  );
  // A line can override the order's own default bird type — e.g. one
  // farmer's load is Sonali while another's, on the same order, is
  // Broiler. Falls back to the order default when a party hasn't been
  // given its own.
  const [birdTypeMap, setBirdTypeMap] = useState(() =>
    Object.fromEntries(existingLines.map((l) => [l[idKey], l.birdType || order.birdType]))
  );
  const [subParties, setSubParties] = useState(() =>
    Object.fromEntries(existingLines.map((l) => [l[idKey], (side === 'farmer' ? l.subFarmers : l.subCustomers) || []]))
  );

  useEffect(() => {
    if (!visible) return;
    setIds(existingLines.map((l) => l[idKey]));
    setUnits(Object.fromEntries(existingLines.map((l) => [l[idKey], l.rateUnit])));
    setRates(Object.fromEntries(existingLines.map((l) => [l[idKey], String(l.rate)])));
    setExpected(Object.fromEntries(existingLines.map((l) => [l[idKey], l.expectedWeightKg ? String(l.expectedWeightKg) : ''])));
    setBirdTypeMap(Object.fromEntries(existingLines.map((l) => [l[idKey], l.birdType || order.birdType])));
    setSubParties(Object.fromEntries(existingLines.map((l) => [l[idKey], (side === 'farmer' ? l.subFarmers : l.subCustomers) || []])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (id) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const setMapValue = (setFn) => (id, value) => setFn((prev) => ({ ...prev, [id]: value }));

  // A newly-added party (no unit chosen for it yet) defaults to whichever
  // unit the order's EXISTING lines on this side already use, instead of
  // always hardcoding 'kg' — adding a 3rd farmer to an order where the
  // first two are piece-priced almost certainly means piece too. Order
  // totals (AppContext's orderTotals) can only cleanly measure shortage/
  // avg-rate in ONE unit per side, so reducing accidental mixing here
  // matters even though a trader can still explicitly pick a different
  // unit for this one party.
  const dominantUnit = (() => {
    const vals = Object.values(units).filter(Boolean);
    if (vals.length === 0) return 'kg';
    return vals.filter((v) => v === 'piece').length > vals.length / 2 ? 'piece' : 'kg';
  })();

  const save = () => {
    const lines = ids.map((id) => {
      const party = items.find((x) => x.id === id);
      const existing = existingLines.find((l) => l[idKey] === id);
      const subs = (subParties[id] || []).filter((sp) => sp.name.trim() || sp.location.trim());
      const lineRateUnit = units[id] || dominantUnit;
      const base = {
        ...(existing || { weighings: [], paymentMode: 'cash', paidAmount: 0 }),
        [idKey]: id,
        rate: rates[id] !== undefined ? Number(rates[id]) : party.defaultRate,
        rateUnit: lineRateUnit,
        // Expected weight is a kg-only concept — cleared for a piece-rate
        // party rather than keeping a stale value from before the switch.
        expectedWeightKg: lineRateUnit === 'piece' ? null : expected[id] ? Number(expected[id]) : null,
        birdType: birdTypeMap[id] || order.birdType,
        location: subs[0]?.location?.trim() || '',
      };
      if (side === 'farmer') {
        base.subFarmers = subs;
        base.companyFarmerName = subs[0]?.name?.trim() || '';
      } else {
        base.subCustomers = subs;
      }
      return base;
    });
    updateOrder(order.id, () => (side === 'farmer' ? { farmerLines: lines } : { customerLines: lines }));
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
            <Text style={type.h1}>{side === 'farmer' ? t('section_loading') : t('section_unloading')}</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={{ color: colors.accent, fontWeight: '600' }}>{t('btn_cancel')}</Text>
            </TouchableOpacity>
          </View>
          <PartyPicker
            title={side === 'farmer' ? t('newOrder_loadingFarmers') : t('newOrder_unloadingCustomers')}
            items={items}
            selectedIds={ids}
            onToggle={toggle}
            onAdd={side === 'farmer' ? addFarmer : addCustomer}
            extraFieldLabel={side === 'farmer' ? t('field_area') : t('field_address')}
            extraFieldKey={side === 'farmer' ? 'area' : 'address'}
            detail={side === 'farmer' ? farmerDetail : customerDetail}
            unitFor={(id) => units[id] || dominantUnit}
            onUnitChange={setMapValue(setUnits)}
            rateFor={(id) => rates[id] ?? ''}
            onRateChange={setMapValue(setRates)}
            expectedFor={(id) => expected[id] ?? ''}
            onExpectedChange={setMapValue(setExpected)}
            birdTypes={birdTypes}
            birdTypeFor={(id) => birdTypeMap[id] || order.birdType}
            onBirdTypeChange={setMapValue(setBirdTypeMap)}
            subPartiesFor={(id) => subParties[id] || []}
            onSubPartiesChange={setMapValue(setSubParties)}
            subPartiesTitle={side === 'farmer' ? t('newOrder_subFarmers') : t('newOrder_subCustomers')}
            subPartyNameLabel={side === 'farmer' ? t('newOrder_subFarmerName') : t('newOrder_subCustomerName')}
            subPartyAddLabel={side === 'farmer' ? t('newOrder_addSubFarmer') : t('newOrder_addSubCustomer')}
            ledgerFor={side === 'farmer' ? farmerLedger : customerLedger}
            t={t}
          />
          <PrimaryButton title={t('btn_save')} onPress={save} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function formatDateTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Route expense total is one lump sum on the Profit & Loss card — this
// breaks it back open into its type groups (Diesel/Toll/...), each with
// its own subtotal and every individual entry underneath, so the trader
// can see what actually makes up that number instead of just the total.
function ExpenseDetailModal({ visible, onClose, expenses, t }) {
  const byType = {};
  (expenses || []).forEach((e) => {
    if (!byType[e.type]) byType[e.type] = [];
    byType[e.type].push(e);
  });
  const total = (expenses || []).reduce((s, e) => s + Number(e.amount || 0), 0);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
            <Text style={type.h1}>{t('section_expenses')}</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={{ color: colors.accent, fontWeight: '600' }}>{t('btn_cancel')}</Text>
            </TouchableOpacity>
          </View>
          {Object.entries(byType).map(([typeName, entries]) => {
            const groupTotal = entries.reduce((s, e) => s + Number(e.amount || 0), 0);
            return (
              <Card key={typeName} style={{ marginBottom: spacing.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{typeName}</Text>
                  <Text style={[type.body, { fontWeight: '700' }]}>
                    {`₹${groupTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </Text>
                </View>
                {entries.map((e, i) => (
                  <View key={e.id || i} style={{ paddingVertical: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <Text style={[type.small, { color: colors.textSecondary, flex: 1, paddingRight: spacing.sm }]}>
                        {e.quantity ? `${e.quantity} L${e.note ? ` — ${e.note}` : ''}` : e.note ? e.note : '—'}
                      </Text>
                      <Text style={type.small}>{`₹${Number(e.amount || 0).toFixed(2)}`}</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>{formatDateTime(e.createdAt)}</Text>
                  </View>
                ))}
              </Card>
            );
          })}
          <View style={[styles.totalBox, { backgroundColor: colors.accentBg }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[type.body, { fontWeight: '700' }]}>{t('label_total')}</Text>
              <Text style={[type.body, { fontWeight: '700' }]}>
                {`₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// `child`: a sub-farmer/sub-customer group nested under its parent line —
// indented, with a smaller dot and a connector mark, so it visually reads
// as "belongs to the row above" instead of just another row in the list.
function StepRow({ label, sub, done, onPress, last, child }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      style={[styles.stepRow, !last && styles.stepRowDivider, child && styles.stepRowChild]}
    >
      {child ? <Text style={styles.stepChildConnector}>{'└'}</Text> : null}
      <View style={[styles.stepDot, done && styles.stepDotDone, child && styles.stepDotChild]}>
        {done && <Text style={{ color: '#fff', fontSize: child ? 9 : 11 }}>{'✓'}</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }, child && { fontSize: 13 }]}>{label}</Text>
        {sub ? <Text style={[type.small, { marginTop: 1 }]}>{sub}</Text> : null}
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 18 }}>{'›'}</Text>
    </TouchableOpacity>
  );
}

function SectionHeading({ icon, children }) {
  return (
    <Text style={[type.h2, { marginBottom: spacing.sm }]}>
      {icon ? `${icon}  ` : ''}
      {children}
    </Text>
  );
}

// Tiny column captions sitting right above the first CalcRow, so "Qty /
// Rate / Amount" only has to be spelled out once per card instead of on
// every single row.
function CalcHeader() {
  return (
    <View style={[styles.calcRow, { marginBottom: 4 }]}>
      <View style={{ flex: 1 }} />
      <Text style={styles.calcHeaderLabel}>Qty</Text>
      <Text style={{ width: 14 }} />
      <Text style={styles.calcHeaderRate}>Rate</Text>
      <Text style={{ width: 16 }} />
      <Text style={styles.calcHeaderAmount}>Amount</Text>
    </View>
  );
}

export default function OrderDetailScreen({ route, navigation }) {
  const { orderId } = route.params;
  const { orders, farmers, customers, staff, orderTotals, lineTotals, subFarmerTotals, setOrderStatus, archiveOrder, staffVisibility, isReadOnly, isTrader, birdTypeLabel, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const [addFarmerOpen, setAddFarmerOpen] = useState(false);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [expenseDetailOpen, setExpenseDetailOpen] = useState(false);
  if (!order) return null;

  const canSee = (key) => isTrader || staffVisibility[key];
  const tot = orderTotals(order);
  // A party's own bird type (set per-farmer/customer in New/Edit Order)
  // can override the order's default — so an order mixing e.g. Sonali and
  // Broiler across its parties shouldn't just show the default pill here;
  // show every distinct bird type actually used.
  const orderBirdTypes = Array.from(
    new Set([...order.farmerLines, ...order.customerLines].map((l) => l.birdType || order.birdType).filter(Boolean))
  );
  const statusLabel = (code) => t(`status_${code}`);
  const farmerName = (id) => farmers.find((f) => f.id === id)?.name || '?';
  const customerName = (id) => customers.find((c) => c.id === id)?.name || '?';
  // Per-line pickup/drop location, falling back to the party's own
  // district wherever the trader didn't bother typing one in.
  const farmerPlace = (line) => line.location || farmers.find((f) => f.id === line.farmerId)?.district;
  const customerPlace = (line) => line.location || customers.find((c) => c.id === line.customerId)?.district;

  // One row per farmer/customer line's MAIN portion, plus one more per
  // named sub-farmer/sub-customer group it has (mixed bird-type/rate —
  // see Loading/Delivery Weighing's own "+ Add new farmer/customer"
  // cards), instead of one row that silently blends every group's weight
  // together under just the main party's name.
  const buildPartyRows = (lines, side) => {
    const idKey = side === 'farmer' ? 'farmerId' : 'customerId';
    const subKey = side === 'farmer' ? 'subFarmers' : 'subCustomers';
    const nameFor = side === 'farmer' ? farmerName : customerName;
    const placeFor = side === 'farmer' ? farmerPlace : customerPlace;
    const canSeeRate = side === 'farmer' ? canSee('loadingRate') : canSee('unloadingRate');
    const canSeeDue = side === 'farmer' ? false : canSee('customerDue');
    return lines.flatMap((line, i) => {
      const isPieceRate = line.rateUnit === 'piece';
      const mainLine = { ...line, weighings: line.weighings.filter((w) => !w.subFarmerId) };
      const mainTotals = lineTotals(mainLine, { additiveWeak: true });
      // `paidAmount` is recorded once for the WHOLE line (main + every
      // sub-party combined) — subtracting it from just the main portion's
      // own amount would show a wrong (and wildly different) "due" on
      // this one row. Due only means anything at the whole-line level, so
      // it's computed from the real full line here and shown once, on
      // this main row.
      const fullLineDue = lineTotals(line, { additiveWeak: true }).due;
      const namedSubParties = (line[subKey] || []).filter((sp) => sp.name);
      const rows = [
        {
          key: `${line[idKey]}-main`,
          label:
            nameFor(line[idKey]) +
            (line.birdType || order.birdType ? ` · ${birdTypeLabel(line.birdType || order.birdType)}` : '') +
            (namedSubParties.length > 0 ? ` (${t(side === 'farmer' ? 'newOrder_mainFarmer' : 'newOrder_mainCustomer')})` : ''),
          sub:
            (placeFor(line) ? `📍${placeFor(line)} · ` : '') +
            (line.companyFarmerName ? `🏭 ${line.companyFarmerName} · ` : '') +
            (mainLine.weighings.length
              ? !isPieceRate || mainTotals.weightKg > 0
                ? `${mainTotals.pieces} pc · ${Number(mainTotals.weightKg || 0).toFixed(3)} kg · avg ${mainTotals.avgWeight.toFixed(3)} kg`
                : `${mainTotals.pieces} pc`
              : t('note_noWeighing')) +
            (canSeeDue && line.weighings.length ? ` · due ₹${fullLineDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '') +
            (canSeeRate ? ` · ₹${Number(line.rate || 0).toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}` : '') +
            (!isPieceRate && line.expectedWeightKg ? ` · expected ~${Number(line.expectedWeightKg).toFixed(3)} kg` : ''),
          done: mainLine.weighings.length > 0,
          lineIndex: i,
          child: false,
          pieces: mainTotals.pieces,
          weightKg: mainTotals.weightKg,
          rate: Number(line.rate || 0),
          amount: mainTotals.amount,
          // The row's own weight/rate/amount below are the FRESH-only
          // portion (normalQuantity × rate = normalAmount) — a lame/weak
          // portion is priced at its own weakRate, not this rate, so it's
          // rendered as its OWN separate row (same pattern) that ADDS on
          // top, rather than being blended into one row whose "pieces ×
          // rate" wouldn't match its total.
          normalQuantity: mainTotals.normalQuantity,
          normalAmount: mainTotals.normalAmount,
          weakQuantity: mainTotals.weakQuantity,
          weakRate: mainTotals.weakRate,
          weakAmount: mainTotals.weakAmount,
          // Each lame/weak batch can have its OWN rate (a trader selling
          // some lame birds to one buyer and the rest to another, at
          // different rates) — kept as its own list so the P&L can show
          // one row per batch instead of blending them into one rate.
          weakBatches: mainTotals.weakBatches,
          isPieceRate,
          birdType: line.birdType || order.birdType,
        },
      ];
      namedSubParties.forEach((sp) => {
        const bucket = subFarmerTotals(line, { additiveWeak: true }).find((b) => b.subFarmerId === sp.id) || {
          pieces: 0,
          weightKg: 0,
          avgWeight: 0,
          rate: Number(sp.rate) > 0 ? Number(sp.rate) : Number(line.rate || 0),
          amount: 0,
          due: 0,
          weakPieces: 0,
          weakWeightKg: 0,
          weakQuantity: 0,
          weakRate: 0,
          weakAmount: 0,
          weakBatches: [],
          normalQuantity: 0,
          normalAmount: 0,
        };
        rows.push({
          key: `${line[idKey]}-${sp.id}`,
          label: sp.name + (sp.birdType ? ` · ${birdTypeLabel(sp.birdType)}` : ''),
          sub:
            (bucket.pieces > 0
              ? !isPieceRate || bucket.weightKg > 0
                ? `${bucket.pieces} pc · ${Number(bucket.weightKg || 0).toFixed(3)} kg · avg ${bucket.avgWeight.toFixed(3)} kg`
                : `${bucket.pieces} pc`
              : t('note_noWeighing')) +
            (canSeeRate ? ` · ₹${bucket.rate.toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}` : '') +
            (canSeeRate && bucket.amount > 0 ? ` · ₹${bucket.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''),
          done: bucket.pieces > 0,
          lineIndex: i,
          child: true,
          pieces: bucket.pieces,
          weightKg: bucket.weightKg,
          rate: bucket.rate,
          amount: bucket.amount,
          normalQuantity: bucket.normalQuantity,
          normalAmount: bucket.normalAmount,
          weakQuantity: bucket.weakQuantity,
          weakRate: bucket.weakRate,
          weakAmount: bucket.weakAmount,
          weakBatches: bucket.weakBatches,
          isPieceRate,
          birdType: sp.birdType || line.birdType || order.birdType,
        });
      });
      // Divider goes after the last row of this farmer/customer's whole
      // group (its last child if it has any, else the main row itself) —
      // never between a parent and its own child — so the divider marks
      // where one party's block ends, not every single row.
      rows.forEach((r, idx) => {
        r.groupEnd = idx === rows.length - 1;
      });
      return rows;
    });
  };
  const farmerRows = buildPartyRows(order.farmerLines, 'farmer');
  const customerRows = buildPartyRows(order.customerLines, 'customer');

  // Same rows as the Loading/Unloading list above, reused for the
  // Profit & Loss card: every group's own weight/rate/amount, then the
  // overall total (already correctly summed across every group's own
  // rate — see lineTotals, and always correct even if a group's been
  // deleted) at the end.
  const farmerPnlRows = farmerRows;
  const customerPnlRows = customerRows;

  const assignedStaff = (order.staffIds || []).map((id) => staff.find((s) => s.id === id)).filter(Boolean);
  const confirmArchiveOrder = () => {
    if (order.archived) {
      archiveOrder(order.id, false);
      return;
    }
    Alert.alert(t('archive_confirmTitle'), t('archive_confirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('archive_action'), onPress: () => archiveOrder(order.id, true) },
    ]);
  };
  // Type-wise breakdown (Diesel/Toll/...) so the summary row isn't just
  // one opaque total — shown as a second line under the entry count.
  const expenseBreakdown = (expenses) => {
    const byType = {};
    expenses.forEach((e) => {
      byType[e.type] = (byType[e.type] || 0) + Number(e.amount || 0);
    });
    return Object.entries(byType)
      .map(([type_, amt]) => `${type_} ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
      .join(' · ');
  };
  const expenseGroups = (() => {
    const byType = {};
    order.expenses.forEach((e) => {
      byType[e.type] = (byType[e.type] || 0) + Number(e.amount || 0);
    });
    return Object.entries(byType).map(([typeName, groupTotal]) => ({ typeName, groupTotal }));
  })();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={type.h1}>{`${t('order_hash')} #${shortOrderId(order.id)}`}</Text>
            <Text style={styles.headerDate}>
              {(() => {
                const pad = (n) => String(n).padStart(2, '0');
                if (!order.createdAt) return order.date;
                const c = new Date(order.createdAt);
                return `${order.date} ${pad(c.getHours())}:${pad(c.getMinutes())}:${pad(c.getSeconds())}`;
              })()}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Pill
              text={statusLabel(order.status)}
              tone={(STATUS_LABELS[order.status] || STATUS_LABELS.new).tone}
            />
            {orderBirdTypes.map((bt) => (
              <Pill key={bt} text={birdTypeLabel(bt)} tone="default" />
            ))}
          </View>
        </View>

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('pdf_orderSummary')}</Text>
          <PdfExportRow
            generateFn={generateOrderSummaryPdf}
            buildParams={() => ({ order, farmerRows, customerRows, tot, expenseGroups, t })}
          />
        </Card>

        {isTrader && !isReadOnly ? (
          <TouchableOpacity
            onPress={confirmArchiveOrder}
            style={{ alignSelf: 'flex-start', marginTop: -spacing.xs }}
          >
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>
              {order.archived ? t('unarchive_action') : t('archive_action')}
            </Text>
          </TouchableOpacity>
        ) : null}

        {isReadOnly ? (
          <Card style={{ backgroundColor: colors.dangerBg, borderColor: colors.danger }}>
            <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
              {t('note_subscriptionReadOnly')}
            </Text>
          </Card>
        ) : null}

        <Card>
          <SectionHeading icon="📋">{t('section_status')}</SectionHeading>
          {isTrader && !isReadOnly ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {STATUS_FLOW.map((s) => {
                const active = s === order.status;
                return (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setOrderStatus(order.id, s)}
                    style={[
                      styles.statusChip,
                      { backgroundColor: active ? colors.accent : colors.card, borderColor: active ? colors.accent : colors.border },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: active ? '700' : '400', color: active ? '#fff' : colors.textSecondary }}>
                      {statusLabel(s)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={type.body}>{statusLabel(order.status)}</Text>
          )}
        </Card>

        {order.status === 'settled' ? (
          <Card style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>
              {t('note_orderLocked')}
            </Text>
            {isTrader ? (
              <Text style={{ color: colors.warning, fontSize: 12, marginTop: 4 }}>
                {t('note_orderLockedTraderHint')}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <Card>
          <SectionHeading icon="👷">{t('section_staff')}</SectionHeading>
          {assignedStaff.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {assignedStaff.map((s) => (
                <View key={s.id} style={styles.staffChip}>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>{`${s.name} · ${s.role}`}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[type.body, { color: colors.textMuted }]}>{t('note_noStaffAssigned')}</Text>
          )}
        </Card>

        <Card>
          <SectionHeading icon="🐔">{t('section_loading')}</SectionHeading>
          {farmerRows.map((r, idx) => (
            <StepRow
              key={r.key}
              label={r.label}
              sub={r.sub}
              done={r.done}
              child={r.child}
              onPress={() => navigation.navigate('LoadingWeighing', { orderId: order.id, lineIndex: r.lineIndex })}
              last={!r.groupEnd || idx === farmerRows.length - 1}
            />
          ))}
          {!isReadOnly && order.status !== 'settled' ? (
            <TouchableOpacity style={{ marginTop: spacing.sm }} onPress={() => setAddFarmerOpen(true)}>
              <Text style={styles.addLink}>{t('order_addFarmer')}</Text>
            </TouchableOpacity>
          ) : null}
        </Card>

        <Card>
          <SectionHeading icon="🚚">{t('section_tripDetails')}</SectionHeading>
          <StepRow
            label={t('section_vehicle')}
            sub={
              order.vehicle.vehicleNumber
                ? `${order.vehicle.vehicleNumber} · ${order.vehicle.totalKm} km`
                : t('note_vehicleNotSet')
            }
            done={!!order.vehicle.vehicleNumber || order.vehicle.totalKm > 0}
            onPress={() => navigation.navigate('Vehicle', { orderId: order.id })}
          />
          <StepRow
            label={t('section_expenses')}
            sub={
              `${order.expenses.length} entries · ₹${tot.expenseTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` +
              (order.expenses.length > 0 ? `\n${expenseBreakdown(order.expenses)}` : '')
            }
            done={order.expenses.length > 0}
            onPress={() => navigation.navigate('Expenses', { orderId: order.id })}
          />
          <StepRow
            label={t('section_mortalityAndWeak')}
            sub={
              [
                order.mortalityCount > 0 ? `${order.mortalityCount} birds · ${Number(order.mortalityWeightKg || 0).toFixed(3)} kg` : null,
                order.rejectedWeakCount > 0 ? `${order.rejectedWeakCount} weak pc` : null,
              ]
                .filter(Boolean)
                .join(' · ') || t('note_noMortality')
            }
            done={order.mortalityCount > 0 || order.rejectedWeakCount > 0}
            onPress={() => navigation.navigate('Mortality', { orderId: order.id })}
            last
          />
        </Card>

        <Card>
          <SectionHeading icon="📦">{t('section_unloading')}</SectionHeading>
          {customerRows.map((r, idx) => (
            <StepRow
              key={r.key}
              label={r.label}
              sub={r.sub}
              done={r.done}
              child={r.child}
              onPress={() => navigation.navigate('DeliveryWeighing', { orderId: order.id, lineIndex: r.lineIndex })}
              last={!r.groupEnd || idx === customerRows.length - 1}
            />
          ))}
          {!isReadOnly && order.status !== 'settled' ? (
            <TouchableOpacity style={{ marginTop: spacing.sm }} onPress={() => setAddCustomerOpen(true)}>
              <Text style={styles.addLink}>{t('order_addCustomer')}</Text>
            </TouchableOpacity>
          ) : null}
        </Card>

        {canSee('profitLoss') ? (
          <Card>
            <SectionHeading icon="💰">{t('section_profit')}</SectionHeading>
            <CalcHeader />
            <Text style={[type.label, { marginBottom: 4 }]}>{t('row_pickupWeight')}</Text>
            {farmerPnlRows.map((r) => (
              // A lame/weak portion is priced at its OWN rate, not this
              // row's rate — rendered as its own row right below (same
              // "qty × rate = amount" shape) so it visibly ADDS to the
              // fresh portion instead of being blended into one row whose
              // numbers wouldn't multiply out to its own total.
              <React.Fragment key={r.key}>
                <CalcRow
                  label={`${r.isPieceRate ? r.normalQuantity : r.pieces} pc`}
                  sublabel={r.birdType ? birdTypeLabel(r.birdType) : undefined}
                  labelSmall
                  weight={tot.pickupUnit === 'piece' ? `${r.normalQuantity} pc` : `${Number(r.normalQuantity || 0).toFixed(3)} kg`}
                  rate={`₹${r.rate.toFixed(2)}`}
                  amount={`₹${r.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  bold={r.isSubtotal}
                />
                {(r.weakBatches || []).map((wb, wi) => (
                  <CalcRow
                    key={wb.id ?? wi}
                    label={`↳ ${t('row_weakBirdAmount')}${r.weakBatches.length > 1 ? ` #${wi + 1}` : ''}`}
                    labelSmall
                    weight={tot.pickupUnit === 'piece' ? `${wb.pieces} pc` : `${Number(wb.weightKg || 0).toFixed(3)} kg`}
                    rate={`₹${wb.rate.toFixed(2)}`}
                    amount={`₹${wb.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  />
                ))}
              </React.Fragment>
            ))}
            <View style={styles.divider} />
            <CalcRow
              label={t('label_totalPickup')}
              weight={tot.pickupUnit === 'piece' ? `${tot.pickupPieces} pc` : `${Number(tot.pickupWeight || 0).toFixed(3)} kg`}
              amount={`₹${tot.purchaseCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              bold
            />
            <View style={styles.divider} />
            <Text style={[type.label, { marginBottom: 4 }]}>{t('row_deliveryWeight')}</Text>
            {customerPnlRows.map((r) => (
              // A lame/weak portion is priced at its OWN rate, not this
              // row's rate — rendered as its own row right below (same
              // "qty × rate = amount" shape) so it visibly ADDS to the
              // fresh portion instead of being blended into one row whose
              // numbers wouldn't multiply out to its own total.
              <React.Fragment key={r.key}>
                <CalcRow
                  label={`${r.isPieceRate ? r.normalQuantity : r.pieces} pc`}
                  sublabel={r.birdType ? birdTypeLabel(r.birdType) : undefined}
                  labelSmall
                  weight={tot.deliveryUnit === 'piece' ? `${r.normalQuantity} pc` : `${Number(r.normalQuantity || 0).toFixed(3)} kg`}
                  rate={`₹${r.rate.toFixed(2)}`}
                  amount={`₹${r.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  bold={r.isSubtotal}
                />
                {(r.weakBatches || []).map((wb, wi) => (
                  <CalcRow
                    key={wb.id ?? wi}
                    label={`↳ ${t('row_weakBirdAmount')}${r.weakBatches.length > 1 ? ` #${wi + 1}` : ''}`}
                    labelSmall
                    weight={tot.deliveryUnit === 'piece' ? `${wb.pieces} pc` : `${Number(wb.weightKg || 0).toFixed(3)} kg`}
                    rate={`₹${wb.rate.toFixed(2)}`}
                    amount={`₹${wb.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  />
                ))}
              </React.Fragment>
            ))}
            <View style={styles.divider} />
            <CalcRow
              label={t('label_totalDelivery')}
              weight={tot.deliveryUnit === 'piece' ? `${tot.deliveryPieces} pc` : `${Number(tot.deliveryWeight || 0).toFixed(3)} kg`}
              amount={`₹${(tot.normalDeliveryAmount + tot.weakAmountTotal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              bold
            />
            {tot.rejectedWeakWeightKg > 0 ? (
              <CalcRow
                label={t('row_weakBirdAmount')}
                sublabel={`${tot.rejectedWeakCount} pc · ${t('row_rejectedWeakAmountNote')}`}
                weight={`${Number(tot.rejectedWeakWeightKg || 0).toFixed(3)} kg`}
                rate={`₹${Number(tot.rejectedWeakRate).toFixed(2)}`}
                amount={`₹${tot.rejectedWeakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              />
            ) : null}
            <View style={[styles.totalBox, { backgroundColor: colors.accentBg }]}>
              <CalcRow label={t('row_totalSaleRevenue')} amount={`₹${tot.saleRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} bold />
            </View>
            <View style={styles.divider} />
            <CalcRow
              label={tot.grossProfit >= 0 ? t('row_grossProfit') : t('row_grossLoss')}
              amount={`₹${Math.abs(tot.grossProfit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            />
            {tot.vehicleCost > 0 ? (
              <CalcRow label={t('row_vehicleCost')} amount={`₹${tot.vehicleCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
            ) : null}
            {order.expenses.length > 0 ? (
              <TouchableOpacity onPress={() => setExpenseDetailOpen(true)}>
                <CalcRow
                  label={t('section_expenses')}
                  sublabel={expenseBreakdown(order.expenses)}
                  amount={`₹${tot.expenseTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                />
              </TouchableOpacity>
            ) : null}
            <View
              style={[
                styles.totalBox,
                { backgroundColor: tot.netProfit >= 0 ? colors.successBg : colors.dangerBg },
              ]}
            >
              <CalcRow
                label={tot.netProfit >= 0 ? t('row_netProfit') : t('row_netLoss')}
                amount={`₹${Math.abs(tot.netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                valueColor={tot.netProfit >= 0 ? colors.success : colors.danger}
                bold
              />
            </View>
          </Card>
        ) : null}

        {canSee('shortage') ? (
          <Card>
            <SectionHeading icon="📉">{t('section_shortageDetail')}</SectionHeading>
            {tot.farmerUnitsMixed || tot.customerUnitsMixed || tot.shortageUnitMismatch ? (
              <View style={{ backgroundColor: colors.warningBg, borderRadius: radius.sm, padding: spacing.sm, marginBottom: spacing.sm }}>
                <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>{t('warning_unitsMixed')}</Text>
              </View>
            ) : null}
            <CalcHeader />
            <CalcRow
              label={t('row_otherShortage')}
              sublabel={`${tot.otherShortagePct.toFixed(1)}%`}
              weight={`${tot.shortageUnit === 'piece' ? tot.otherShortageQty.toFixed(0) : tot.otherShortageQty.toFixed(3)} ${tot.shortageUnit === 'piece' ? 'pc' : 'kg'}`}
              rate={`₹${tot.avgRate.toFixed(2)}`}
              amount={`₹${tot.otherShortageAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              valueColor={tot.otherShortagePct > 5 ? colors.danger : colors.textSecondary}
            />
            {tot.mortalityCount > 0 || tot.mortalityQty > 0 ? (
              <CalcRow
                label={t('row_mortalityShortage')}
                sublabel={`${tot.mortalityCount} birds`}
                weight={`${tot.shortageUnit === 'piece' ? tot.mortalityQty.toFixed(0) : tot.mortalityQty.toFixed(3)} ${tot.shortageUnit === 'piece' ? 'pc' : 'kg'}`}
                rate={`₹${tot.avgRate.toFixed(2)}`}
                amount={`₹${tot.mortalityAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                valueColor={colors.textSecondary}
              />
            ) : null}
            <View
              style={[
                styles.totalBox,
                { backgroundColor: tot.shortagePct > 5 ? colors.dangerBg : colors.accentBg },
              ]}
            >
              <CalcRow
                label={t('row_shortage')}
                sublabel={`${tot.shortagePct.toFixed(1)}%`}
                weight={`${tot.shortageUnit === 'piece' ? tot.shortageQty.toFixed(0) : tot.shortageQty.toFixed(3)} ${tot.shortageUnit === 'piece' ? 'pc' : 'kg'}`}
                rate={`₹${tot.avgRate.toFixed(2)}`}
                amount={`₹${tot.shortageValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                valueColor={tot.shortagePct > 5 ? colors.danger : colors.textSecondary}
                bold
              />
            </View>
          </Card>
        ) : null}
      </ScrollView>

      <AddPartyModal visible={addFarmerOpen} onClose={() => setAddFarmerOpen(false)} order={order} side="farmer" />
      <AddPartyModal visible={addCustomerOpen} onClose={() => setAddCustomerOpen(false)} order={order} side="customer" />
      <ExpenseDetailModal visible={expenseDetailOpen} onClose={() => setExpenseDetailOpen(false)} expenses={order.expenses} t={t} />
    </SafeAreaView>
  );
}

// weight/rate/amount each sit in their own fixed-width, right-aligned
// column so the numbers (and the "=" signs) line up vertically across
// every row, whether or not that particular row has a weight × rate —
// a row with just a plain amount (Total, Net Profit, ...) leaves the
// first two columns blank but its amount still lands in the same column.
function CalcRow({ label, sublabel, weight, rate, amount, valueColor, bold, labelSmall }) {
  // Every symbol that should line up across rows ("×" and "=") gets its
  // OWN fixed-width column, separate from the number next to it — if "×"
  // were just a prefix inside the rate string ("× ₹110.00"), right-
  // aligning that whole string would shift the "×" left or right
  // depending on how many digits the rate has (₹110.00 vs ₹100). Same
  // logic for "=" against the amount. `rate`/`weight` are passed as bare
  // numbers with no symbol baked in.
  return (
    <View style={styles.calcRow}>
      <View style={{ flex: 1, paddingRight: spacing.xs }}>
        <Text style={[type.body, { color: colors.textSecondary }, labelSmall && { fontSize: 13 }]} numberOfLines={1}>{label}</Text>
        {sublabel ? (
          <Text style={{ fontSize: 11, fontStyle: 'italic', color: colors.textMuted }} numberOfLines={1}>
            {sublabel}
          </Text>
        ) : null}
      </View>
      <Text style={styles.calcWeight} numberOfLines={1}>{weight || ''}</Text>
      <Text style={styles.calcTimes}>{rate ? '×' : ''}</Text>
      <Text style={styles.calcRate} numberOfLines={1}>{rate || ''}</Text>
      <Text style={styles.calcEquals}>{weight ? '=' : ''}</Text>
      <Text
        style={[
          styles.calcAmount,
          bold && { fontWeight: '700' },
          valueColor && { color: valueColor },
        ]}
        numberOfLines={1}
      >
        {amount}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  calcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  calcWeight: {
    width: 88,
    textAlign: 'right',
    fontSize: 13,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  calcTimes: {
    width: 14,
    textAlign: 'center',
    fontSize: 13,
    color: colors.textMuted,
  },
  calcRate: {
    width: 68,
    textAlign: 'right',
    fontSize: 13,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  calcEquals: {
    width: 16,
    textAlign: 'center',
    fontSize: 13,
    color: colors.textMuted,
  },
  calcAmount: {
    width: 110,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  calcHeaderLabel: {
    width: 88,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  calcHeaderRate: {
    width: 68,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  calcHeaderAmount: {
    width: 110,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerDate: { color: colors.accent, fontSize: 13, fontWeight: '700', marginTop: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  stepRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.success, borderColor: colors.success },
  stepRowChild: { paddingLeft: spacing.lg },
  stepChildConnector: { color: colors.textMuted, fontSize: 14, marginRight: -4 },
  stepDotChild: { width: 16, height: 16, borderRadius: 8 },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
  // marginHorizontal cancels out paddingHorizontal so the Row inside gets
  // the exact same width as every other (unboxed) row in the card — the
  // tinted box only bleeds outward visually, it doesn't actually shrink
  // the content, which would otherwise shift the "×"/"=" columns out of
  // alignment with the rows above it.
  totalBox: {
    borderRadius: radius.md,
    marginHorizontal: -spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginTop: spacing.sm,
  },
  staffChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.accentBg,
  },
});
