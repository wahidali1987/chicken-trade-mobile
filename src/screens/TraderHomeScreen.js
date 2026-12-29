import React, { useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp, STATUS_FLOW } from '../context/AppContext';
import { Card, Pill, StatBox, SelectDropdown, ScreenHeader, EmptyState } from '../components/UI';
import { colors, spacing, radius, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

export default function TraderHomeScreen({ navigation }) {
  const { orders, farmers, customers, orderTotals, isReadOnly, birdTypeLabel, t } = useApp();
  const [statusFilter, setStatusFilter] = useState(null); // null = All

  const statusLabel = (code) => t(`status_${code}`);
  const statusOptions = [t('status_all'), ...STATUS_FLOW.map(statusLabel), t('status_archived')];
  const labelToStatus = Object.fromEntries(STATUS_FLOW.map((s) => [statusLabel(s), s]));

  const activeOrders = orders.filter((o) => !o.archived);
  const selectedLabel = statusFilter ? statusLabel(statusFilter) : t('status_all');
  const isArchivedView = statusFilter === 'archived';
  const count = isArchivedView
    ? orders.filter((o) => o.archived).length
    : statusFilter
      ? activeOrders.filter((o) => o.status === statusFilter).length
      : activeOrders.length;
  // Orders otherwise come in local-cache/sync order (not necessarily
  // chronological, e.g. after a pull merge) — newest date always on top
  // is what a trader actually expects from "today's orders".
  const visibleOrders = (
    isArchivedView
      ? orders.filter((o) => o.archived)
      : statusFilter
        ? activeOrders.filter((o) => o.status === statusFilter)
        : activeOrders
  )
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const farmerInfo = (id) => {
    const f = farmers.find((x) => x.id === id);
    return f ? { name: f.name, district: f.district } : { name: '?', district: null };
  };
  const customerInfo = (id) => {
    const c = customers.find((x) => x.id === id);
    return c ? { name: c.name, district: c.district } : { name: '?', district: null };
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader
        title={t('screen_allOrders')}
        right={
          isReadOnly ? null : (
            <TouchableOpacity style={styles.newBtn} onPress={() => navigation.navigate('NewOrder')}>
              <Text style={styles.newBtnText}>{t('btn_newOrder')}</Text>
            </TouchableOpacity>
          )
        }
      />

      <View style={styles.filterRow}>
        <View style={{ flex: 1 }}>
          <StatBox label={selectedLabel} value={String(count)} />
        </View>
        <View style={{ flex: 1 }}>
          <SelectDropdown
            label={t('section_status')}
            value={selectedLabel}
            options={statusOptions}
            onChange={(label) => {
              if (label === t('status_all')) setStatusFilter(null);
              else if (label === t('status_archived')) setStatusFilter('archived');
              else setStatusFilter(labelToStatus[label]);
            }}
          />
        </View>
      </View>

      <FlatList
        data={visibleOrders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        renderItem={({ item }) => {
          const s = STATUS_LABELS[item.status] || STATUS_LABELS.new;
          const accentColor = { default: colors.border, warning: colors.warning, success: colors.success, danger: colors.danger }[s.tone] || colors.border;
          const tot = orderTotals(item);
          // Per-bird average weight lost in transit — loading avg minus
          // delivery avg, not the same as shortagePct (which is total
          // weight-based, not per-bird).
          const avgLoadingWeight = tot.pickupPieces > 0 ? tot.pickupWeight / tot.pickupPieces : 0;
          const avgDeliveryWeight = tot.deliveryPieces > 0 ? tot.deliveryWeight / tot.deliveryPieces : 0;
          const avgShortageDiff = avgLoadingWeight - avgDeliveryWeight;
          const firstFarmerLine = item.farmerLines[0];
          const firstCustomerLine = item.customerLines[0];
          const farmer = firstFarmerLine ? farmerInfo(firstFarmerLine.farmerId) : null;
          const customer = firstCustomerLine ? customerInfo(firstCustomerLine.customerId) : null;
          // Prefer the per-order pickup/drop location over the party's
          // own district — a farmer's trips don't always start at home.
          const farmerPlace = firstFarmerLine?.location || farmer?.district;
          const customerPlace = firstCustomerLine?.location || customer?.district;
          // A party's own bird type (set per-farmer/customer in New/Edit
          // Order) can override the order's default — so an order mixing
          // e.g. Sonali and Broiler across its parties shouldn't just show
          // the default here; show every distinct bird type actually used.
          const orderBirdTypes = Array.from(
            new Set(
              [...item.farmerLines, ...item.customerLines]
                .map((l) => l.birdType || item.birdType)
                .filter(Boolean)
            )
          );
          const birdTypeDisplay = orderBirdTypes.map((bt) => birdTypeLabel(bt)).join(' / ');
          return (
            <TouchableOpacity
              onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
              activeOpacity={0.7}
            >
              <Card style={[styles.orderCard, { borderLeftColor: accentColor }]}>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>
                    {`🐔 ${t('order_hash')} #${shortOrderId(item.id)}`}
                    {birdTypeDisplay ? ` · ${birdTypeDisplay}` : ''}
                  </Text>
                  <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>{item.date}</Text>
                </View>
                <Text style={[type.body, { color: colors.textSecondary, marginTop: 4 }]}>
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
                {/* shortageQty/avgRate are in whichever unit this order is
                    actually priced in (pieces for a piece-only order) —
                    hardcoding "kg" here showed a piece-count labeled as
                    kg, and a per-piece rate labeled as per-kg.
                    Shortage-per-km only makes physical sense as a WEIGHT
                    rate (birds losing water weight over the trip) — a
                    bird either survives the trip or doesn't, so "0.11
                    pc/km" has no real meaning and is left out for a
                    piece-only order. */}
                <Text style={[type.small, { color: colors.textMuted, marginTop: spacing.xs }]}>
                  {`\u{1F4C9} ${tot.shortagePct.toFixed(1)}% (${
                    tot.shortageUnit === 'piece' ? tot.shortageQty.toFixed(0) : tot.shortageQty.toFixed(3)
                  } ${tot.shortageUnit === 'piece' ? 'pc' : 'kg'})   ↕️ ₹${(tot.avgDeliveryRate - tot.avgRate).toFixed(2)}/${tot.shortageUnit === 'piece' ? 'piece' : 'kg'}` +
                    (item.vehicle.totalKm > 0
                      ? `   \u{1F6E3}️ ${(item.vehicle.totalKm / 2).toFixed(0)} km` +
                        (tot.shortageUnit === 'piece'
                          ? ''
                          : `   ⚖️ ${(tot.shortageQty / (item.vehicle.totalKm / 2)).toFixed(2)} kg/km`)
                      : '')}
                </Text>
                {avgLoadingWeight > 0 && avgDeliveryWeight > 0 ? (
                  <Text style={[type.small, { color: colors.textMuted, marginTop: 2 }]}>
                    {`\u{1F424} Avg shortage: ${avgShortageDiff.toFixed(3)} kg/bird`}
                  </Text>
                ) : null}
                <View style={styles.divider} />
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <Pill text={statusLabel(item.status)} tone={s.tone} />
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: tot.netProfit >= 0 ? colors.success : colors.danger,
                      }}
                    >
                      {`${tot.netProfit >= 0 ? '▲' : '▼'} ₹${Math.abs(tot.netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  </View>
                  {!isReadOnly && item.status !== 'settled' ? (
                    <TouchableOpacity
                      onPress={() => navigation.navigate('NewOrder', { editOrderId: item.id })}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>{`✏️ ${t('btn_editOrder')}`}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </Card>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <EmptyState icon="🐔" text={statusFilter ? t('emptyOrdersFiltered') : t('emptyOrders')} />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  newBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  newBtnText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  filterRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  orderCard: { borderLeftWidth: 4, borderRadius: radius.lg },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
});
