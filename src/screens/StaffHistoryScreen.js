import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, Pill, StatBox, EmptyState } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

// Trader-facing trip history for one staff member — tapped from Manage
// Staff's "X trips so far" line, so the trader can see exactly which
// orders that count covers rather than just the number.
export default function StaffHistoryScreen({ route, navigation }) {
  const { staffId } = route.params;
  const { staff, orders, farmers, customers, t } = useApp();
  const member = staff.find((s) => s.id === staffId);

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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        <Text style={type.h1}>{member?.name || '?'}</Text>
        {member ? <Text style={[type.small, { marginTop: -8 }]}>{`${member.role} · ${member.mobile}`}</Text> : null}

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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
