import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { shortOrderId } from '../utils/format';

const EXPENSE_TYPES = ['Diesel', 'Khana', 'Toll', 'Police', 'Other'];

export default function ExpensesScreen({ route }) {
  const { orderId } = route.params;
  const { orders, addExpense, removeExpense } = useApp();
  const order = orders.find((o) => o.id === orderId);

  const [type_, setType_] = useState('Diesel');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const total = order.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const submit = () => {
    if (!amount) {
      Alert.alert('Amount daalein');
      return;
    }
    addExpense(orderId, { type: type_, amount: Number(amount), note });
    setAmount('');
    setNote('');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Text style={type.h1}>Order #{shortOrderId(order.id)} \u2014 kharcha</Text>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>Ab tak ki entries</Text>
          {order.expenses.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Koi entry nahi hai abhi.</Text>
          ) : (
            order.expenses.map((e, i) => (
              <View key={i} style={styles.expenseRow}>
                <Text style={type.body}>{e.type}{e.note ? ` \u2014 ${e.note}` : ''}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text style={type.body}>{'\u20b9'}{e.amount}</Text>
                  <TouchableOpacity onPress={() => removeExpense(orderId, i)}>
                    <Text style={{ color: colors.danger, fontSize: 12 }}>Hatayein</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
          <View style={styles.totalRow}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Total</Text>
            <Text style={{ fontWeight: '700', color: colors.text }}>
              {'\u20b9'}{total.toLocaleString('en-IN')}
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={[type.label, { marginBottom: 6 }]}>Type</Text>
          <ChoiceChips options={EXPENSE_TYPES} value={type_} onChange={setType_} />
          <View style={{ marginTop: spacing.sm }}>
            <LabeledInput
              label="Amount"
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
            />
            <LabeledInput
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="Jaise: naka pe diya"
            />
          </View>
          <TouchableOpacity onPress={submit} style={styles.addBtn}>
            <Text style={styles.addBtnText}>Kharcha add karein</Text>
          </TouchableOpacity>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  expenseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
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
