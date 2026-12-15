import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput } from '../components/UI';
import { colors, spacing, type } from '../theme';

export default function VehicleScreen({ route, navigation }) {
  const { orderId } = route.params;
  const { orders, updateVehicle, t } = useApp();
  const order = orders.find((o) => o.id === orderId);

  const [vehicleNumber, setVehicleNumber] = useState(order.vehicle.vehicleNumber || '');
  const [ratePerKm, setRatePerKm] = useState(String(order.vehicle.ratePerKm || ''));
  const [startKm, setStartKm] = useState(String(order.vehicle.startKm || ''));
  const [endKm, setEndKm] = useState(String(order.vehicle.endKm || ''));

  // Total km is derived from start/end odometer readings, not typed
  // directly — avoids the trader having to do the subtraction themselves.
  const totalKm = Math.max(0, Number(endKm || 0) - Number(startKm || 0));
  const cost = Number(ratePerKm || 0) * totalKm;

  const save = () => {
    updateVehicle(orderId, {
      vehicleNumber,
      ratePerKm: Number(ratePerKm || 0),
      startKm: Number(startKm || 0),
      endKm: Number(endKm || 0),
      totalKm,
    });
    navigation.goBack();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Text style={type.h1}>{t('vehicle_title')}</Text>

        <Card>
          <LabeledInput label="Vehicle number" value={vehicleNumber} onChangeText={setVehicleNumber} placeholder="Jaise: HR-05-AB-1234" />
          <LabeledInput label="Rate /km" value={ratePerKm} onChangeText={setRatePerKm} keyboardType="numeric" />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <LabeledInput label="Start km" value={startKm} onChangeText={setStartKm} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <LabeledInput label="End km" value={endKm} onChangeText={setEndKm} keyboardType="numeric" />
            </View>
          </View>
          <View style={styles.totalRow}>
            <Text style={{ color: colors.textSecondary }}>{t('row_totalKm')}</Text>
            <Text style={{ fontWeight: '600', color: colors.text }}>{totalKm} km</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={{ fontWeight: '700', color: colors.text }}>Gadi ka kharcha</Text>
            <Text style={{ fontWeight: '700', color: colors.text }}>
              {'₹'}{cost.toLocaleString('en-IN')}
            </Text>
          </View>
        </Card>

        <PrimaryButton title={t('btn_save')} onPress={save} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
});
