import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';

export default function DeliveryWeighingScreen({ route, navigation }) {
  const { orderId, lineIndex } = route.params;
  const { orders, customers, addWeighing, removeWeighing, updateOrder, lineTotals } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const line = order.customerLines[lineIndex];
  const customer = customers.find((c) => c.id === line.customerId);

  const [pieces, setPieces] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [paymentMode, setPaymentMode] = useState(line.paymentMode);
  const [paidAmount, setPaidAmount] = useState(String(line.paidAmount || ''));

  const totals = lineTotals(line);

  const addReading = () => {
    if (!pieces || !weightKg) {
      Alert.alert('Pieces aur wajan dono bharein');
      return;
    }
    addWeighing(orderId, 'customer', lineIndex, {
      pieces: Number(pieces),
      weightKg: Number(weightKg),
    });
    setPieces('');
    setWeightKg('');
  };

  const savePayment = () => {
    updateOrder(orderId, (o) => {
      const lines = [...o.customerLines];
      lines[lineIndex] = { ...lines[lineIndex], paymentMode, paidAmount: Number(paidAmount || 0) };
      return { customerLines: lines };
    });
    navigation.goBack();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Text style={type.h1}>{customer?.name} \u2014 delivery wajan</Text>
        <Text style={[type.small, { marginTop: -8 }]}>
          Rate: \u20b9{line.rate}/{line.rateUnit === 'piece' ? 'piece' : 'kg'}
          {line.expectedWeightKg ? ` \u00b7 Expected ~${line.expectedWeightKg} kg` : ''}
        </Text>

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>
            Wajan ki dhaar (har kaante ki reading)
          </Text>
          {line.weighings.map((w, i) => (
            <View key={i} style={styles.readingRow}>
              <Text style={type.small}>{i + 1}</Text>
              <Text style={type.body}>{w.pieces} pc</Text>
              <Text style={type.body}>{w.weightKg} kg</Text>
              <TouchableOpacity
                style={{ marginLeft: 'auto' }}
                onPress={() => removeWeighing(orderId, 'customer', lineIndex, i)}
              >
                <Text style={{ color: colors.danger, fontSize: 12 }}>Hatayein</Text>
              </TouchableOpacity>
            </View>
          ))}

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label="Pieces"
                value={pieces}
                onChangeText={setPieces}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label="Wajan (kg)"
                value={weightKg}
                onChangeText={setWeightKg}
                keyboardType="numeric"
              />
            </View>
          </View>
          <TouchableOpacity onPress={addReading}>
            <Text style={styles.addLink}>+ Ek aur reading add karein</Text>
          </TouchableOpacity>

          <View style={styles.totalsBox}>
            <Row label="Total" value={`${totals.pieces} pc \u00b7 ${totals.weightKg} kg`} />
            <Row label="Avg wajan/bird" value={`${totals.avgWeight.toFixed(2)} kg`} />
            <Row label="Amount" value={`\u20b9${totals.amount.toLocaleString('en-IN')}`} />
          </View>
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>Customer se payment</Text>
          <Text style={[type.label, { marginBottom: 6 }]}>Payment mode</Text>
          <ChoiceChips
            options={['Cash', 'Online', 'Cheque']}
            value={paymentMode}
            onChange={setPaymentMode}
          />
          <View style={{ marginTop: spacing.sm }}>
            <LabeledInput
              label="Mila hua amount"
              value={paidAmount}
              onChangeText={setPaidAmount}
              keyboardType="numeric"
            />
          </View>
          {Number(paidAmount || 0) < totals.amount ? (
            <Text style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>
              Due: \u20b9{(totals.amount - Number(paidAmount || 0)).toLocaleString('en-IN')}
            </Text>
          ) : null}
        </Card>

        <PrimaryButton title="Delivery save karein" onPress={savePayment} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={{ fontSize: 12, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  readingRow: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  addLink: { color: colors.accent, fontSize: 13, marginTop: 6, fontWeight: '600' },
  totalsBox: {
    backgroundColor: colors.successBg,
    borderRadius: 8,
    padding: 10,
    marginTop: spacing.sm,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
});
