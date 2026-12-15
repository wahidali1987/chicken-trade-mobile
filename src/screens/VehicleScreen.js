import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';

export default function VehicleScreen({ route, navigation }) {
  const { orderId } = route.params;
  const { orders, updateVehicle, isReadOnly, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const isLocked = order.status === 'settled' || isReadOnly;

  // Odometer is the default (start/end km, total is derived so the
  // trader never subtracts by hand) — but a broken odometer means the
  // trader only knows the total (pulled from Google Maps), not the
  // start/end readings, so "manual" lets them type just that number.
  const [kmMode, setKmMode] = useState(order.vehicle.kmEntryMode || 'odometer');
  const [vehicleNumber, setVehicleNumber] = useState(order.vehicle.vehicleNumber || '');
  const [ratePerKm, setRatePerKm] = useState(String(order.vehicle.ratePerKm || ''));
  const [startKm, setStartKm] = useState(String(order.vehicle.startKm || ''));
  const [endKm, setEndKm] = useState(String(order.vehicle.endKm || ''));
  const [manualTotalKm, setManualTotalKm] = useState(
    order.vehicle.kmEntryMode === 'manual' ? String(order.vehicle.totalKm || '') : ''
  );

  // Recently-used vehicle numbers (most recent order first) so the trader
  // can tap instead of retyping the same number every trip — no separate
  // storage, just derived from past orders' own saved vehicle numbers.
  // Dedupe on a stripped-down form (no spaces/hyphens, uppercased) rather
  // than exact string match — "HR 05 AB 1234" and "HR-05-AB-1234" are the
  // same plate typed two different ways and shouldn't show as two chips.
  const normalizePlate = (v) => v.replace(/[\s-]+/g, '').toUpperCase();
  const recentVehicleNumbers = [...orders]
    .filter((o) => o.id !== orderId && !o.archived && o.vehicle.vehicleNumber?.trim())
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((o) => o.vehicle.vehicleNumber.trim())
    .filter((v, i, arr) => arr.findIndex((x) => normalizePlate(x) === normalizePlate(v)) === i)
    .slice(0, 6);

  const totalKm =
    kmMode === 'manual'
      ? Number(manualTotalKm || 0)
      : Math.max(0, Number(endKm || 0) - Number(startKm || 0));
  const cost = Number(ratePerKm || 0) * totalKm;

  const save = () => {
    if (isLocked) {
      navigation.goBack();
      return;
    }
    updateVehicle(orderId, {
      vehicleNumber,
      ratePerKm: Number(ratePerKm || 0),
      startKm: kmMode === 'manual' ? 0 : Number(startKm || 0),
      endKm: kmMode === 'manual' ? 0 : Number(endKm || 0),
      totalKm,
      kmEntryMode: kmMode,
    });
    navigation.goBack();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        <Text style={type.h1}>{t('vehicle_title')}</Text>

        {isLocked ? (
          <Card style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>{isReadOnly && order.status !== 'settled' ? t('note_subscriptionReadOnly') : t('note_orderLocked')}</Text>
          </Card>
        ) : null}

        <Card>
          {!isLocked ? (
            <>
              <LabeledInput label={t('field_vehicleNumber')} value={vehicleNumber} onChangeText={setVehicleNumber} placeholder="Jaise: HR-05-AB-1234" />
              {recentVehicleNumbers.length > 0 ? (
                <View style={{ marginTop: -spacing.xs, marginBottom: spacing.sm }}>
                  <ChoiceChips
                    options={recentVehicleNumbers}
                    value={recentVehicleNumbers.includes(vehicleNumber) ? vehicleNumber : null}
                    onChange={setVehicleNumber}
                  />
                </View>
              ) : null}
              <LabeledInput label={t('field_ratePerKm')} value={ratePerKm} onChangeText={setRatePerKm} keyboardType="numeric" />

              <View style={{ marginBottom: spacing.sm }}>
                <ChoiceChips
                  options={[t('vehicle_modeOdometer'), t('vehicle_modeManual')]}
                  value={kmMode === 'manual' ? t('vehicle_modeManual') : t('vehicle_modeOdometer')}
                  onChange={(v) => setKmMode(v === t('vehicle_modeManual') ? 'manual' : 'odometer')}
                />
              </View>

              {kmMode === 'manual' ? (
                <LabeledInput
                  label={t('field_totalKmManual')}
                  value={manualTotalKm}
                  onChangeText={setManualTotalKm}
                  keyboardType="numeric"
                />
              ) : (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('field_startKm')} value={startKm} onChangeText={setStartKm} keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('field_endKm')} value={endKm} onChangeText={setEndKm} keyboardType="numeric" />
                  </View>
                </View>
              )}
            </>
          ) : (
            <Text style={type.body}>{vehicleNumber || '—'}</Text>
          )}
          <View style={styles.totalRow}>
            <Text style={{ color: colors.textSecondary }}>{t('row_totalKm')}</Text>
            <Text style={{ fontWeight: '600', color: colors.text }}>{totalKm} km</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{t('vehicle_costLabel')}</Text>
            <Text style={{ fontWeight: '700', color: colors.text }}>
              {'₹'}{cost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
          </View>
        </Card>

        {!isLocked ? <PrimaryButton title={t('btn_save')} onPress={save} /> : null}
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
