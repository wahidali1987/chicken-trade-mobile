import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, Pill, StatBox, EmptyState, PrimaryButton, LabeledInput, ChoiceChips, DateField } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

const todayIso = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatMonth(ym) {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}
// Shifts a 'YYYY-MM' string by `delta` months — used by the prev/next
// steppers on the "which month is this payment for" picker, since a
// payment often lands in a DIFFERENT month than the salary it's actually
// clearing (e.g. October's salary paid in November).
function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Same oldest-month-first waterfall as AppContext's staffLedger, but run
// against the payment the trader is still typing in (not yet saved) —
// so they can see BEFORE hitting save whether this amount only clears
// the month they picked, or rolls over to clear earlier backlog too with
// money left as an advance.
function previewMonthlyBreakdown(member, pendingAmount, pendingForMonth) {
  const rate = Number(member?.rate || 0);
  const payments = member?.payments || [];
  const months = new Set();
  payments.forEach((p) => {
    const m = p.forMonth || (p.date ? p.date.slice(0, 7) : null);
    if (m) months.add(m);
  });
  const cur = currentMonth();
  const [cy, cm] = cur.split('-').map(Number);
  months.add(cur);
  months.add(`${cm === 1 ? cy - 1 : cy}-${String(cm === 1 ? 12 : cm - 1).padStart(2, '0')}`);
  if (pendingForMonth) months.add(pendingForMonth);

  let pool = payments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number(pendingAmount || 0);
  const breakdown = Array.from(months)
    .sort()
    .map((month) => {
      const applied = Math.max(0, Math.min(pool, rate));
      pool -= applied;
      return { month, cleared: applied >= rate };
    });
  return { breakdown, advance: pool };
}

// Trader-facing trip + payroll history for one staff member — tapped from
// Manage Staff's "X trips so far" line, so the trader can see exactly
// which orders that count covers, and also manage their daily/monthly
// pay (earnings logged + payments actually made) right here instead of a
// separate screen.
export default function StaffHistoryScreen({ route, navigation }) {
  const { staffId } = route.params;
  const {
    staff,
    orders,
    farmers,
    customers,
    staffLedger,
    addStaffEarning,
    deleteStaffEarning,
    addStaffPayment,
    deleteStaffPayment,
    isReadOnly,
    t,
  } = useApp();
  const member = staff.find((s) => s.id === staffId);

  const [screenTab, setScreenTab] = useState('trips'); // 'trips' | 'payment'
  const [payrollOpen, setPayrollOpen] = useState(false);
  const [tab, setTab] = useState('earning'); // 'earning' | 'payment'
  const [date, setDate] = useState(todayIso());
  const [days, setDays] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [forMonth, setForMonth] = useState(currentMonth());

  const myOrders = orders
    .filter((o) => !o.archived && o.staffIds?.includes(staffId))
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const settledCount = myOrders.filter((o) => o.status === 'settled').length;
  const totalKm = myOrders.reduce((s, o) => s + Number(o.vehicle.totalKm || 0) / 2, 0);

  const farmerInfo = (id) => {
    const f = farmers.find((x) => x.id === id);
    return f ? { name: f.name, district: f.district } : null;
  };
  const customerInfo = (id) => {
    const c = customers.find((x) => x.id === id);
    return c ? { name: c.name, district: c.district } : null;
  };

  if (!member) return null;
  const isDaily = member.payType === 'daily';
  const ledger = staffLedger(member.id);

  const resetPayrollForm = () => {
    setDate(todayIso());
    setDays('');
    setAmount('');
    setNote('');
    setPaymentMode('Cash');
    setForMonth(currentMonth());
  };

  const openPayroll = () => {
    resetPayrollForm();
    setTab(isDaily ? 'earning' : 'payment');
    setPayrollOpen(true);
  };

  const onDaysChange = (v) => {
    setDays(v);
    if (isDaily && v) setAmount(String(Number(v) * Number(member.rate || 0)));
  };

  const submitEarning = () => {
    if (!amount) return;
    addStaffEarning(member.id, { date, days: isDaily ? Number(days) || 0 : null, amount, note });
    resetPayrollForm();
    setPayrollOpen(false);
  };

  const submitPayment = () => {
    if (!amount) return;
    addStaffPayment(member.id, {
      date,
      amount,
      paymentMode: paymentMode.toLowerCase(),
      note,
      forMonth: isDaily ? undefined : forMonth,
    });
    resetPayrollForm();
    setPayrollOpen(false);
  };

  const confirmDeleteEarning = (id) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => deleteStaffEarning(member.id, id) },
    ]);
  };

  const confirmDeletePayment = (id) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => deleteStaffPayment(member.id, id) },
    ]);
  };

  const combinedPayroll = [
    ...ledger.earnings.map((e) => ({ ...e, kind: 'earning' })),
    ...ledger.payments.map((p) => ({ ...p, kind: 'payment' })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        enableOnAndroid
        extraScrollHeight={20}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={type.h1}>{member?.name || '?'}</Text>
        {member ? (
          <Text style={[type.small, { marginTop: -8 }]}>
            {`${member.role} · ${member.mobile} · ${t(`payType_${member.payType || 'monthly'}`)} · ₹${Number(member.rate || 0).toLocaleString('en-IN')}${isDaily ? `/${t('label_day')}` : `/${t('label_month')}`}`}
          </Text>
        ) : null}

        <ChoiceChips
          options={[t('tab_trips'), t('staff_payment')]}
          value={screenTab === 'trips' ? t('tab_trips') : t('staff_payment')}
          onChange={(v) => setScreenTab(v === t('tab_trips') ? 'trips' : 'payment')}
        />

        {screenTab === 'trips' ? (
          <>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox label={t('label_tripsSoFar')} value={String(myOrders.length)} />
          <StatBox label={t('staffHome_completed')} value={String(settledCount)} />
          <StatBox label={t('staffHome_kmDriven')} value={`${totalKm.toFixed(0)} km`} />
        </View>

        {myOrders.length === 0 ? (
          <EmptyState icon="🚚" text={t('note_noStaffTrips')} />
        ) : (
          myOrders.map((o) => {
            const s = STATUS_LABELS[o.status] || STATUS_LABELS.new;
            const firstFarmerLine = o.farmerLines[0];
            const firstCustomerLine = o.customerLines[0];
            const farmer = firstFarmerLine ? farmerInfo(firstFarmerLine.farmerId) : null;
            const customer = firstCustomerLine ? customerInfo(firstCustomerLine.customerId) : null;
            const farmerPlace = firstFarmerLine?.location || farmer?.district;
            const customerPlace = firstCustomerLine?.location || customer?.district;
            return (
              <TouchableOpacity key={o.id} onPress={() => navigation.navigate('OrderDetail', { orderId: o.id })}>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={type.h2}>{`🐔 ${t('order_hash')} #${shortOrderId(o.id)}`}</Text>
                    <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>{o.date}</Text>
                  </View>
                  <Pill text={t(`status_${o.status}`)} tone={s.tone} />
                  <Text style={[type.body, { color: colors.textSecondary, marginTop: spacing.xs }]}>
                    {'🧑‍🌾 '}
                    {farmer ? (
                      <Text style={{ fontWeight: '700', color: colors.text }}>{farmer.name}</Text>
                    ) : (
                      t('field_farmerNotSet')
                    )}
                    {farmerPlace ? (
                      <Text style={{ fontSize: 11, fontStyle: 'italic', color: colors.textMuted }}>
                        {`\n    📍${farmerPlace}`}
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[type.body, { color: colors.textSecondary, marginTop: spacing.xs }]}>
                    {'🏬 '}
                    {customer ? (
                      <Text style={{ fontWeight: '700', color: colors.text }}>{customer.name}</Text>
                    ) : (
                      t('field_customerNotSet')
                    )}
                    {customerPlace ? (
                      <Text style={{ fontSize: 11, fontStyle: 'italic', color: colors.textMuted }}>
                        {`\n    📍${customerPlace}`}
                      </Text>
                    ) : null}
                  </Text>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
          </>
        ) : (
          <>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox
            label={isDaily ? t('label_totalEarned') : t('field_monthlySalary')}
            value={`₹${ledger.totalEarned.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          />
          <StatBox label={t('label_totalPaid')} value={`₹${ledger.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
          <StatBox
            label={ledger.advance > 0 ? t('field_totalAdvance') : t('field_totalDue')}
            value={`₹${(ledger.advance > 0 ? ledger.advance : ledger.due).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            valueColor={ledger.advance > 0 ? colors.success : ledger.due > 0 ? colors.danger : colors.success}
          />
        </View>

        {!isDaily ? (
          <Card>
            <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('label_monthwiseStatus')}</Text>
            {ledger.monthlyBreakdown.map((m) => (
              <View key={m.month} style={styles.ledgerRow}>
                <Text style={type.body}>{formatMonth(m.month)}</Text>
                {m.status === 'cleared' ? (
                  <Pill text={t('status_cleared')} tone="success" />
                ) : (
                  <Pill
                    text={`${m.status === 'partial' ? `₹${m.paid.toLocaleString('en-IN')} / ` : ''}₹${m.shortfall.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('label_dueSoFar')}`}
                    tone="danger"
                  />
                )}
              </View>
            ))}
          </Card>
        ) : null}

        <Card>
          <View style={styles.rowBetween}>
            <Text style={type.h2}>{t('staff_payment')}</Text>
            {!payrollOpen && !isReadOnly ? (
              <TouchableOpacity onPress={openPayroll}>
                <Text style={styles.link}>{`+ ${t('staff_payment')}`}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {payrollOpen ? (
            <View style={{ marginTop: spacing.sm }}>
              {isDaily ? (
                <ChoiceChips
                  options={[t('tab_earning'), t('tab_payment')]}
                  value={tab === 'earning' ? t('tab_earning') : t('tab_payment')}
                  onChange={(v) => {
                    setTab(v === t('tab_earning') ? 'earning' : 'payment');
                    resetPayrollForm();
                  }}
                />
              ) : null}
              <View style={{ marginTop: spacing.sm }}>
                <DateField label="Date" value={date} onChange={setDate} />
                {!isDaily && tab === 'payment' ? (
                  <View style={{ marginBottom: spacing.sm }}>
                    <Text style={[type.label, { marginBottom: 4 }]}>{t('label_countsTowardMonth')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                      <TouchableOpacity onPress={() => setForMonth((m) => shiftMonth(m, -1))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={styles.monthArrow}>{'‹'}</Text>
                      </TouchableOpacity>
                      <Text style={[type.body, { fontWeight: '700' }]}>{formatMonth(forMonth)}</Text>
                      <TouchableOpacity onPress={() => setForMonth((m) => shiftMonth(m, 1))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={styles.monthArrow}>{'›'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
                {tab === 'earning' && isDaily ? (
                  <>
                    {isDaily ? (
                      <LabeledInput label={t('field_daysWorked')} value={days} onChangeText={onDaysChange} keyboardType="numeric" />
                    ) : null}
                    <LabeledInput label={t('field_amount')} value={amount} onChangeText={setAmount} keyboardType="numeric" />
                    <LabeledInput label={t('field_noteOptional')} value={note} onChangeText={setNote} />
                    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton title={t('btn_addEarning')} onPress={submitEarning} />
                      </View>
                      <TouchableOpacity style={styles.cancelBtn} onPress={() => setPayrollOpen(false)}>
                        <Text style={{ color: colors.textSecondary }}>{t('btn_cancel')}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <>
                    <LabeledInput label={t('field_amount')} value={amount} onChangeText={setAmount} keyboardType="numeric" />
                    {!isDaily && amount ? (
                      (() => {
                        const preview = previewMonthlyBreakdown(member, amount, forMonth);
                        return (
                          <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: -8, marginBottom: spacing.sm }}>
                            {preview.breakdown
                              .filter((b) => b.cleared)
                              .map((b) => `✅ ${formatMonth(b.month)}`)
                              .join('  ·  ')}
                            {preview.advance > 0
                              ? `${preview.breakdown.some((b) => b.cleared) ? '  ·  ' : ''}+₹${preview.advance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('field_totalAdvance')}`
                              : ''}
                          </Text>
                        );
                      })()
                    ) : null}
                    <Text style={[type.label, { marginBottom: 6 }]}>{t('field_paymentMode')}</Text>
                    <ChoiceChips options={['Cash', 'Online', 'Cheque']} value={paymentMode} onChange={setPaymentMode} />
                    <View style={{ marginTop: spacing.sm }}>
                      <LabeledInput label={t('field_paymentNote')} value={note} onChangeText={setNote} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton title={t('btn_addPayment')} onPress={submitPayment} />
                      </View>
                      <TouchableOpacity style={styles.cancelBtn} onPress={() => setPayrollOpen(false)}>
                        <Text style={{ color: colors.textSecondary }}>{t('btn_cancel')}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </View>
            </View>
          ) : null}

          {combinedPayroll.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: spacing.sm }}>{t('note_noExpenseEntries')}</Text>
          ) : (
            <View style={{ marginTop: spacing.sm }}>
              {combinedPayroll.map((item) => (
                <View key={`${item.kind}-${item.id}`} style={styles.ledgerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.small, { fontWeight: '600' }]}>
                      {item.kind === 'earning'
                        ? `${t('tab_earning')}${isDaily && item.days ? ` · ${item.days} ${t('label_day')}` : ''}`
                        : `${t('tab_payment')} · ${item.paymentMode ? item.paymentMode[0].toUpperCase() + item.paymentMode.slice(1) : ''}${!isDaily && item.forMonth ? ` · ${formatMonth(item.forMonth)}` : ''}`}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textMuted }}>{item.date}</Text>
                    {item.note ? <Text style={{ fontSize: 11, color: colors.textMuted, fontStyle: 'italic' }}>{item.note}</Text> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '700', color: item.kind === 'earning' ? colors.text : colors.success }}>
                      {`₹${Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                    {!isReadOnly ? (
                      <TouchableOpacity onPress={() => (item.kind === 'earning' ? confirmDeleteEarning(item.id) : confirmDeletePayment(item.id))}>
                        <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '600' }}>{t('btn_remove')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
          </>
        )}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  cancelBtn: { justifyContent: 'center', paddingHorizontal: spacing.md },
  monthArrow: { color: colors.accent, fontSize: 24, fontWeight: '700' },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
