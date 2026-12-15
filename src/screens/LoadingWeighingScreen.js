import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';

export default function LoadingWeighingScreen({ route, navigation }) {
  const { orderId, lineIndex } = route.params;
  const { orders, farmers, addWeighing, removeWeighing, updateOrder, lineTotals } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const line = order.farmerLines[lineIndex];
  const farmer = farmers.find((f) => f.id === line.farmerId);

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
    addWeighing(orderId, 'farmer', lineIndex, {
      pieces: Number(pieces),
      weightKg: Number(weightKg),
    });
    setPieces('');
    setWeightKg('');
  };

  const savePayment = () => {
    updateOrder(orderId, (o) => {
      const lines = [...o.farmerLines];
      lines[lineIndex] = { ...lines[lineIndex], paymentMode, paidAmount: Number(paidAmount || 0) };
      return { farmerLines: lines };
    });
    navigation.goBack();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Text style={type.h1}>{farmer?.name} \u2014 loading wajan</Text>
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
                onPress={() => removeWeighing(orderId, 'farmer', lineIndex, i)}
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
          </View>
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>Farmer ko payment</Text>
          <Text style={[type.label, { marginBottom: 6 }]}>Payment mode</Text>
          <ChoiceChips
            options={['Cash', 'Online', 'Cheque']}
            value={paymentMode}
            onChange={setPaymentMode}
          />
          <View style={{ marginTop: spacing.sm }}>
            <LabeledInput
              label="Diya gaya amount"
              value={paidAmount}
              onChangeText={setPaidAmount}
              keyboardType="numeric"
            />
          </View>
        </Card>

        <PrimaryButton title="Loading save karein" onPress={savePayment} />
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
    backgroundColor: colors.accentBg,
    borderRadius: 8,
    padding: 10,
    marginTop: spacing.sm,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
});
