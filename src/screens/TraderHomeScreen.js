import React, { useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp, STATUS_FLOW } from '../context/AppContext';
import { Card, Pill, StatBox, SelectDropdown, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

export default function TraderHomeScreen({ navigation }) {
  const { orders, farmers, customers, orderTotals, t } = useApp();
  const [statusFilter, setStatusFilter] = useState(null); // null = All

  const statusLabel = (code) => t(`status_${code}`);
  const statusOptions = [t('status_all'), ...STATUS_FLOW.map(statusLabel)];
  const labelToStatus = Object.fromEntries(STATUS_FLOW.map((s) => [statusLabel(s), s]));

  const selectedLabel = statusFilter ? statusLabel(statusFilter) : t('status_all');
  const count = statusFilter ? orders.filter((o) => o.status === statusFilter).length : orders.length;
  const visibleOrders = statusFilter ? orders.filter((o) => o.status === statusFilter) : orders;

  const farmerName = (id) => farmers.find((f) => f.id === id)?.name || '?';
  const customerName = (id) => customers.find((c) => c.id === id)?.name || '?';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader
        title={t('screen_allOrders')}
        right={
          <TouchableOpacity style={styles.newBtn} onPress={() => navigation.navigate('NewOrder')}>
            <Text style={styles.newBtnText}>{t('btn_newOrder')}</Text>
          </TouchableOpacity>
        }
      />

      <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <View style={{ flex: 1 }}>
          <StatBox label={selectedLabel} value={String(count)} />
        </View>
        <View style={{ flex: 1 }}>
          <SelectDropdown
            label={t('section_status')}
            value={selectedLabel}
            options={statusOptions}
            onChange={(label) => setStatusFilter(label === t('status_all') ? null : labelToStatus[label])}
          />
        </View>
      </View>

      <FlatList
        data={visibleOrders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        renderItem={({ item }) => {
          const s = STATUS_LABELS[item.status] || STATUS_LABELS.new;
          const totals = orderTotals(item);
          const firstFarmer = item.farmerLines[0]?.farmerId;
          const firstCustomer = item.customerLines[0]?.customerId;
          return (
            <TouchableOpacity
              onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>Order #{shortOrderId(item.id)}</Text>
                  <Pill text={statusLabel(item.status)} tone={s.tone} />
                </View>
                <Text style={[type.body, { color: colors.textSecondary, marginTop: 4 }]}>
                  {firstFarmer ? farmerName(firstFarmer) : 'Farmer nahi set'} {'→'}{' '}
                  {firstCustomer ? customerName(firstCustomer) : 'Customer nahi set'}
                </Text>
                <Text style={[type.small, { marginTop: 4 }]}>
                  Due ₹{totals.customerDue.toLocaleString('en-IN')}
                </Text>
              </Card>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <Text style={{ textAlign: 'center', color: colors.textMuted, marginTop: 40 }}>
            {statusFilter ? t('emptyOrdersFiltered') : t('emptyOrders')}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  newBtn: {
    backgroundColor: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  newBtnText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
