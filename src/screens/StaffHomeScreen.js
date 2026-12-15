import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, Pill, StatBox, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

export default function StaffHomeScreen({ navigation }) {
  const { staff, orders, session, t } = useApp();
  const current = staff.find((s) => s.id === session?.staffId);
  const staffId = session?.staffId;

  const myOrders = orders.filter((o) => o.staffIds.includes(staffId));
  const completed = myOrders.filter((o) => o.status === 'settled').length;
  const totalKm = myOrders.reduce((s, o) => s + Number(o.vehicle.totalKm || 0), 0);
  const totalExpenseEntries = myOrders.reduce((s, o) => s + o.expenses.length, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('staffHome_myOrders')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        {current ? (
          <Text style={[type.small]}>
            {current.name} · {current.role}
          </Text>
        ) : null}

        {myOrders.map((o) => {
          const s = STATUS_LABELS[o.status] || STATUS_LABELS.new;
          return (
            <TouchableOpacity
              key={o.id}
              onPress={() => navigation.navigate('OrderDetail', { orderId: o.id })}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>Order #{shortOrderId(o.id)}</Text>
                  <Pill text={t(`status_${o.status}`)} tone={s.tone} />
                </View>
                <Text style={[type.small, { marginTop: 4 }]}>
                  Loading: {o.farmerLines.filter((l) => l.weighings.length).length}/
                  {o.farmerLines.length} done
                </Text>
                <Text style={type.small}>
                  Unloading: {o.customerLines.filter((l) => l.weighings.length).length}/
                  {o.customerLines.length} done
                </Text>
              </Card>
            </TouchableOpacity>
          );
        })}
        {myOrders.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>Koi order assign nahi hai abhi.</Text>
        ) : null}

        <Text style={[type.h2, { marginTop: spacing.sm }]}>{t('staffHome_weeklyWork')}</Text>
        <View style={styles.statsGrid}>
          <StatBox label={t('staffHome_completed')} value={String(completed)} />
          <StatBox label={t('staffHome_kmDriven')} value={`${totalKm} km`} />
          <StatBox label={t('staffHome_expenseEntries')} value={String(totalExpenseEntries)} />
        </View>
        <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' }}>
          Rate, payment aur profit sirf trader ko dikhta hai.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statsGrid: { flexDirection: 'row', gap: spacing.sm },
});
