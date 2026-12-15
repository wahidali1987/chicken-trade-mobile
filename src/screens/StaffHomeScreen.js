import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, Pill, StatBox, ScreenHeader, EmptyState } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

export default function StaffHomeScreen({ navigation }) {
  const { staff, orders, farmers, customers, session, t } = useApp();
  const current = staff.find((s) => s.id === session?.staffId);
  const staffId = session?.staffId;

  const farmerInfo = (fid) => {
    const f = farmers.find((x) => x.id === fid);
    return f ? { name: f.name, district: f.district } : null;
  };
  const customerInfo = (cid) => {
    const c = customers.find((x) => x.id === cid);
    return c ? { name: c.name, district: c.district } : null;
  };

  const myOrders = orders
    .filter((o) => o.staffIds.includes(staffId) && !o.archived)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const completed = myOrders.filter((o) => o.status === 'settled').length;
  const totalKm = myOrders.reduce((s, o) => s + Number(o.vehicle.totalKm || 0), 0);
  const totalExpenseEntries = myOrders.reduce((s, o) => s + o.expenses.length, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('staffHome_myOrders')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        {current ? (
          <Text style={[type.small]}>
            {current.name} · {current.role}
          </Text>
        ) : null}

        <Text style={type.h2}>{t('staffHome_weeklyWork')}</Text>
        <View style={styles.statsGrid}>
          <StatBox label={t('staffHome_completed')} value={String(completed)} />
          <StatBox label={t('staffHome_kmDriven')} value={`${totalKm} km`} />
          <StatBox label={t('staffHome_expenseEntries')} value={String(totalExpenseEntries)} />
        </View>

        {myOrders.map((o) => {
          const s = STATUS_LABELS[o.status] || STATUS_LABELS.new;
          const firstFarmerLine = o.farmerLines[0];
          const firstCustomerLine = o.customerLines[0];
          const farmer = firstFarmerLine ? farmerInfo(firstFarmerLine.farmerId) : null;
          const customer = firstCustomerLine ? customerInfo(firstCustomerLine.customerId) : null;
          const farmerPlace = firstFarmerLine?.location || farmer?.district;
          const customerPlace = firstCustomerLine?.location || customer?.district;
          return (
            <TouchableOpacity
              key={o.id}
              onPress={() => navigation.navigate('OrderDetail', { orderId: o.id })}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>{`${t('order_hash')} #${shortOrderId(o.id)}`}</Text>
                  <Pill text={t(`status_${o.status}`)} tone={s.tone} />
                </View>
                <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700', marginTop: 2 }}>{o.date}</Text>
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
                <Text style={[type.small, { marginTop: spacing.xs }]}>
                  {`${t('section_loading')}: ${o.farmerLines.filter((l) => l.weighings.length).length}/${o.farmerLines.length} ${t('label_done')}`}
                </Text>
                <Text style={type.small}>
                  {`${t('section_unloading')}: ${o.customerLines.filter((l) => l.weighings.length).length}/${o.customerLines.length} ${t('label_done')}`}
                </Text>
              </Card>
            </TouchableOpacity>
          );
        })}
        {myOrders.length === 0 ? (
          <EmptyState icon="🚚" text="Koi order assign nahi hai abhi." />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statsGrid: { flexDirection: 'row', gap: spacing.sm },
});
