import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips, Pill, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';

// "Trader" isn't really a job title like the others — picking it hands
// that staff account the full trader drawer and every trader-only
// permission (see AppContext's `isTrader`), not just a different label.
const ROLES = ['Driver', 'Manager', 'Helper', 'Trader'];
const PAY_TYPES = ['daily', 'monthly'];

function randomPassword() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// Picking "Trader" is a trust decision (full co-owner access), not just
// another job title — confirm before it takes effect either on the add
// form or when editing an existing staff member's role.
function confirmRoleChange(value, setRole) {
  if (value === 'Trader') {
    Alert.alert(
      'Trader access dena hai?',
      'Ye staff ko bilkul trader jaisi full access de dega — naya order banana, farmers/customers/staff manage karna, settings, sab kuch.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Haan, de do', onPress: () => setRole(value) },
      ]
    );
  } else {
    setRole(value);
  }
}

// Rough performance signal built from two things staff can actually
// influence, not raw profit (which depends on rates the trader
// negotiates, not staff): shortage% (already load-normalized) and
// route-expense-per-km (diesel top-ups/toll/food — deliberately
// excludes the vehicle's rate×km cost, since that's a fixed trader
// rate, not a staff choice). Dividing expense by km also removes the
// "longer trip = naturally more shortage/cost" distance bias that raw
// totals would have. Both metrics are ranked relative to the other
// staff (not a fixed cutoff) and averaged into one score. Only settled
// orders count (numbers aren't final till then); fewer than 2 isn't
// enough to rank meaningfully.
function computeStaffRatings(staffList, orders, orderTotals) {
  const stats = staffList.map((s) => {
    const theirOrders = orders.filter((o) => o.status === 'settled' && o.staffIds?.includes(s.id));
    if (theirOrders.length < 2) {
      return { staffId: s.id, avgShortagePct: null, avgExpensePerKm: null, orderCount: theirOrders.length, rating: null };
    }
    const shortagePcts = theirOrders.map((o) => orderTotals(o).shortagePct);
    const avgShortagePct = shortagePcts.reduce((a, b) => a + b, 0) / shortagePcts.length;

    const withKm = theirOrders.filter((o) => Number(o.vehicle.totalKm) > 0);
    const avgExpensePerKm = withKm.length
      ? withKm.reduce((sum, o) => sum + orderTotals(o).expenseTotal / o.vehicle.totalKm, 0) / withKm.length
      : null;

    return { staffId: s.id, avgShortagePct, avgExpensePerKm, orderCount: theirOrders.length, rating: null };
  });

  // Percentile rank (0 = best, 1 = worst) for one metric, lower-is-better.
  const percentileRanks = (key) => {
    const withValue = stats.filter((s) => s[key] !== null).sort((a, b) => a[key] - b[key]);
    const n = withValue.length;
    const ranks = new Map();
    withValue.forEach((s, i) => ranks.set(s.staffId, n > 1 ? i / (n - 1) : 0));
    return ranks;
  };
  const shortageRanks = percentileRanks('avgShortagePct');
  const expenseRanks = percentileRanks('avgExpensePerKm');

  const scored = stats
    .filter((s) => s.avgShortagePct !== null)
    .map((s) => {
      const parts = [shortageRanks.get(s.staffId)];
      if (expenseRanks.has(s.staffId)) parts.push(expenseRanks.get(s.staffId));
      return { ...s, score: parts.reduce((a, b) => a + b, 0) / parts.length };
    })
    .sort((a, b) => a.score - b.score);

  const n = scored.length;
  scored.forEach((s, i) => {
    const pct = n > 1 ? i / (n - 1) : 0;
    s.rating = pct <= 0.25 ? 'veryGood' : pct <= 0.5 ? 'good' : pct <= 0.75 ? 'average' : 'poor';
  });

  const byId = Object.fromEntries(stats.map((s) => [s.staffId, s]));
  scored.forEach((s) => {
    byId[s.staffId].rating = s.rating;
  });
  return byId;
}

const RATING_TONE = { veryGood: 'success', good: 'success', average: 'warning', poor: 'danger' };

// Trader-only screen: staff never sign up on their own, the trader
// creates the account here, sets a password, and shares it with them
// (WhatsApp/verbal) — see AuthScreen's staff login.
export default function ManageStaffScreen({ navigation }) {
  const { staff, orders, orderTotals, staffLedger, addStaff, updateStaff, toggleStaffActive, isReadOnly, t } = useApp();
  const ratings = computeStaffRatings(staff, orders, orderTotals);
  const [showArchived, setShowArchived] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState('Driver');
  const [password, setPassword] = useState(randomPassword());
  const [editingId, setEditingId] = useState(null);

  const resetAddForm = () => {
    setName('');
    setMobile('');
    setRole('Driver');
    setPassword(randomPassword());
  };

  const submit = async () => {
    if (isReadOnly) return;
    if (!name || !mobile || !password) {
      Alert.alert('Naam, mobile aur password zaroori hai');
      return;
    }
    try {
      await addStaff({ name, mobile, role, password });
      Alert.alert('Staff add ho gaya', `Password: ${password}\nIse staff ke sath share kar dein — ye dobara nahi dikhega.`);
      resetAddForm();
      setAddOpen(false);
    } catch (e) {
      Alert.alert('Staff add nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  const confirmToggleActive = (s) => {
    if (s.active === false) {
      toggleStaffActive(s.id);
      return;
    }
    Alert.alert(t('staff_deactivateConfirmTitle'), t('staff_deactivateConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('action_deactivate'), style: 'destructive', onPress: () => toggleStaffActive(s.id) },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('manage_staffTitle')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        <ChoiceChips
          options={[t('status_active'), t('status_archived')]}
          value={showArchived ? t('status_archived') : t('status_active')}
          onChange={(v) => setShowArchived(v === t('status_archived'))}
        />

        {staff.filter((s) => (showArchived ? s.active === false : s.active !== false)).map((s) => {
          const tripCount = orders.filter((o) => !o.archived && o.staffIds?.includes(s.id)).length;
          return (
          <Card key={s.id}>
            <TouchableOpacity onPress={() => navigation.navigate('StaffHistory', { staffId: s.id })}>
              <View style={styles.rowBetween}>
                <Text style={type.h2}>{s.name}</Text>
                <Pill
                  text={s.active === false ? t('status_inactive') : t('status_active')}
                  tone={s.active === false ? 'danger' : 'success'}
                />
              </View>
              <Text style={[type.small, { marginTop: 4 }]}>
                {s.role} · {s.mobile}
              </Text>
              <Text style={[type.small, { marginTop: 2, color: colors.textMuted }]}>
                {`${tripCount} ${t('label_tripsSoFar')}`}
              </Text>
            </TouchableOpacity>
            {ratings[s.id]?.rating ? (
              <View style={{ marginTop: spacing.xs }}>
                <Pill text={t(`rating_${ratings[s.id].rating}`)} tone={RATING_TONE[ratings[s.id].rating]} />
              </View>
            ) : (
              <Text style={[type.small, { marginTop: spacing.xs, color: colors.textMuted }]}>
                {t('rating_notEnoughData')}
              </Text>
            )}
            {(() => {
              const ledger = staffLedger(s.id);
              return (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs }}>
                  <Text style={[type.small, { color: colors.textMuted }]}>
                    {`${t(`payType_${s.payType || 'monthly'}`)} · ₹${Number(s.rate || 0).toLocaleString('en-IN')}${s.payType === 'daily' ? `/${t('label_day')}` : `/${t('label_month')}`}`}
                  </Text>
                  {ledger.due > 0 ? (
                    <Pill text={`${t('label_dueSoFar')} ₹${ledger.due.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="danger" />
                  ) : ledger.advance > 0 ? (
                    <Pill text={`${t('field_totalAdvance')} ₹${ledger.advance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} tone="success" />
                  ) : null}
                </View>
              );
            })()}
            {!isReadOnly ? (
              <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm }}>
                <TouchableOpacity onPress={() => setEditingId(editingId === s.id ? null : s.id)}>
                  <Text style={styles.link}>{t('btn_edit')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmToggleActive(s)}>
                  <Text style={[styles.link, { color: colors.danger }]}>
                    {s.active === false ? t('action_activate') : t('action_deactivate')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {editingId === s.id && !isReadOnly ? (
              <EditStaffForm staff={s} onSave={updateStaff} onClose={() => setEditingId(null)} />
            ) : null}
          </Card>
          );
        })}

        {isReadOnly ? (
          <Card style={{ backgroundColor: colors.dangerBg, borderColor: colors.danger }}>
            <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
              {t('note_subscriptionReadOnly')}
            </Text>
          </Card>
        ) : (
          <Card>
            <TouchableOpacity onPress={() => setAddOpen(true)}>
              <Text style={styles.addLink}>{t('manage_addStaff')}</Text>
            </TouchableOpacity>
          </Card>
        )}
      </ScrollView>

      <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={styles.modalHeader}>
            <Text style={type.h1}>{t('manage_addStaff')}</Text>
            <TouchableOpacity
              onPress={() => {
                resetAddForm();
                setAddOpen(false);
              }}
            >
              <Text style={styles.doneLink}>{t('btn_cancel')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
            keyboardShouldPersistTaps="handled"
          >
            <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
            <LabeledInput label={t('field_mobile')} value={mobile} onChangeText={setMobile} keyboardType="numeric" />
            <Text style={[type.label, { marginBottom: 6 }]}>{t('field_role')}</Text>
            <ChoiceChips options={ROLES} value={role} onChange={(v) => confirmRoleChange(v, setRole)} />
            <View style={{ marginTop: spacing.sm }}>
              <LabeledInput
                label={t('field_passwordShare')}
                value={password}
                onChangeText={setPassword}
              />
            </View>
            <PrimaryButton title={t('btn_add')} onPress={submit} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function EditStaffForm({ staff, onSave, onClose }) {
  const { t } = useApp();
  const [name, setName] = useState(staff.name);
  const [mobile, setMobile] = useState(staff.mobile);
  const [role, setRole] = useState(staff.role);
  const [payType, setPayType] = useState(staff.payType || 'monthly');
  const [rate, setRate] = useState(staff.rate ? String(staff.rate) : '');

  return (
    <View style={{ marginTop: spacing.sm }}>
      <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
      <LabeledInput label={t('field_mobile')} value={mobile} onChangeText={setMobile} keyboardType="numeric" />
      <Text style={[type.label, { marginBottom: 6 }]}>{t('field_role')}</Text>
      <ChoiceChips options={ROLES} value={role} onChange={(v) => confirmRoleChange(v, setRole)} />
      <View style={{ marginTop: spacing.sm }}>
        <Text style={[type.label, { marginBottom: 6 }]}>{t('field_payType')}</Text>
        <ChoiceChips options={PAY_TYPES.map((p) => t(`payType_${p}`))} value={t(`payType_${payType}`)} onChange={(v) => setPayType(v === t('payType_daily') ? 'daily' : 'monthly')} />
      </View>
      <LabeledInput
        label={payType === 'daily' ? t('field_dailyRate') : t('field_monthlySalary')}
        value={rate}
        onChangeText={setRate}
        keyboardType="numeric"
      />
      <PrimaryButton
        title={t('btn_save')}
        onPress={() => {
          onSave(staff.id, { name, mobile, role, payType, rate: Number(rate) || 0 });
          onClose();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  doneLink: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
