import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { shortOrderId } from '../utils/format';

const EXPENSE_TYPES = ['Diesel', 'Khana', 'Toll', 'Police', 'Staff', 'Other'];

function formatDateTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExpensesScreen({ route }) {
  const { orderId } = route.params;
  const { orders, staff, addExpense, removeExpense, isReadOnly, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const isLocked = order.status === 'settled' || isReadOnly;
  // A "Staff" expense is money actually handed to one specific staff
  // member on this trip — only ever one of the people assigned to it, not
  // the whole staff list.
  const assignedStaff = staff.filter((s) => (order.staffIds || []).includes(s.id));
  const staffName = (id) => staff.find((s) => s.id === id)?.name || '?';

  const [type_, setType_] = useState('Diesel');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState('');
  const [staffId, setStaffId] = useState(assignedStaff[0]?.id || null);

  const total = order.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const byType = {};
  order.expenses.forEach((e) => {
    if (!byType[e.type]) byType[e.type] = [];
    byType[e.type].push(e);
  });
  const groups = Object.entries(byType).map(([typeName, entries]) => ({
    typeName,
    entries: [...entries].reverse(),
    groupTotal: entries.reduce((s, e) => s + Number(e.amount || 0), 0),
  }));

  const confirmRemoveExpense = (expenseId) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => removeExpense(orderId, expenseId) },
    ]);
  };

  const submit = () => {
    if (isLocked) return;
    if (!amount) {
      Alert.alert('Amount daalein');
      return;
    }
    if (type_ === 'Staff') {
      if (!staffId) {
        Alert.alert('Staff select karein');
        return;
      }
      // Only one "Staff" expense per staff member per order — this
      // becomes their earning for the whole trip, so a second entry
      // for the same person here would double-count it.
      const alreadyAdded = order.expenses.some((e) => e.type === 'Staff' && e.staffId === staffId);
      if (alreadyAdded) {
        Alert.alert(`${staffName(staffId)} ka expense is order me already add ho chuka hai`);
        return;
      }
    }
    addExpense(orderId, {
      type: type_,
      amount: Number(amount),
      note,
      quantity: type_ === 'Diesel' && quantity ? Number(quantity) : undefined,
      staffId: type_ === 'Staff' ? staffId : undefined,
    });
    setAmount('');
    setNote('');
    setQuantity('');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 3 }}
        enableOnAndroid
        extraScrollHeight={20}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={type.h1}>{`Order #${shortOrderId(order.id)} \u2014 ${t('nav_expenses')}`}</Text>

        {isLocked ? (
          <Card style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>{isReadOnly && order.status !== 'settled' ? t('note_subscriptionReadOnly') : t('note_orderLocked')}</Text>
          </Card>
        ) : null}

        {!isLocked ? (
          <Card>
            <Text style={[type.label, { marginBottom: 6 }]}>{t('field_type')}</Text>
            <ChoiceChips options={EXPENSE_TYPES} value={type_} onChange={setType_} />
            <View style={{ marginTop: spacing.sm }}>
              <LabeledInput
                label={t('field_amount')}
                value={amount}
                onChangeText={setAmount}
                keyboardType="numeric"
              />
              {type_ === 'Diesel' ? (
                <LabeledInput
                  label={t('field_quantity')}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="numeric"
                />
              ) : null}
              {type_ === 'Staff' ? (
                assignedStaff.length > 0 ? (
                  <View style={{ marginBottom: spacing.sm }}>
                    <Text style={[type.label, { marginBottom: 6 }]}>{t('field_staffMember')}</Text>
                    <ChoiceChips
                      options={assignedStaff.map((s) => s.name)}
                      value={staffName(staffId)}
                      onChange={(v) => setStaffId(assignedStaff.find((s) => s.name === v)?.id)}
                    />
                  </View>
                ) : (
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: spacing.sm }}>
                    {t('note_noStaffAssigned')}
                  </Text>
                )
              ) : null}
              <LabeledInput
                label={t('field_noteOptional')}
                value={note}
                onChangeText={setNote}
                placeholder="Jaise: naka pe diya"
              />
            </View>
            <TouchableOpacity onPress={submit} style={styles.addBtn}>
              <Text style={styles.addBtnText}>{t('btn_addExpense')}</Text>
            </TouchableOpacity>
          </Card>
        ) : null}

        <Card>
          <View style={styles.listHeader}>
            <Text style={type.h2}>{t('expenses_soFar')}</Text>
            <Text style={{ fontWeight: '700', color: colors.text }}>
              {t('label_total')}: {'\u20b9'}{total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
          </View>
          {order.expenses.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t('note_noExpenseEntries')}</Text>
          ) : (
            groups.map(({ typeName, entries, groupTotal }) => (
              <View key={typeName} style={{ marginBottom: spacing.sm }}>
                <View style={styles.groupHeader}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{typeName}</Text>
                  <Text style={[type.body, { fontWeight: '700' }]}>
                    {'\u20b9'}{groupTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </View>
                {entries.map((e) => (
                  <View key={e.id} style={styles.expenseRow}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <Text style={[type.body, { flex: 1, paddingRight: spacing.sm }]}>
                        {e.staffId
                          ? `${staffName(e.staffId)}${e.note ? ` \u2014 ${e.note}` : ''}`
                          : e.quantity
                            ? `${e.quantity} L${e.note ? ` \u2014 ${e.note}` : ''}`
                            : e.note || '\u2014'}
                      </Text>
                      <Text style={type.body}>{'\u20b9'}{Number(e.amount || 0).toFixed(2)}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>{formatDateTime(e.createdAt)}</Text>
                      {!isLocked ? (
                        <TouchableOpacity onPress={() => confirmRemoveExpense(e.id)}>
                          <Text style={{ color: colors.danger, fontSize: 12 }}>{t('btn_remove')}</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            ))
          )}
        </Card>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  expenseRow: {
    paddingVertical: 6,
    paddingLeft: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  addBtn: {
    backgroundColor: colors.text,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  addBtnText: { color: '#fff', fontWeight: '600' },
});
