import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp, STATUS_FLOW } from '../context/AppContext';
import { Card, Pill } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { STATUS_LABELS } from '../data/constants';
import { shortOrderId } from '../utils/format';

function StepRow({ label, sub, done, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.stepRow}>
      <View style={[styles.stepDot, done && styles.stepDotDone]}>
        {done && <Text style={{ color: '#fff', fontSize: 11 }}>{'✓'}</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={type.body}>{label}</Text>
        {sub ? <Text style={type.small}>{sub}</Text> : null}
      </View>
      <Text style={{ color: colors.textMuted }}>{'›'}</Text>
    </TouchableOpacity>
  );
}

export default function OrderDetailScreen({ route, navigation }) {
  const { orderId } = route.params;
  const { orders, farmers, customers, orderTotals, session, setOrderStatus, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  if (!order) return null;

  const isTrader = session?.role === 'trader';
  const tot = orderTotals(order);
  const statusLabel = (code) => t(`status_${code}`);
  const farmerName = (id) => farmers.find((f) => f.id === id)?.name || '?';
  const customerName = (id) => customers.find((c) => c.id === id)?.name || '?';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
      >
        <View style={styles.rowBetween}>
          <Text style={type.h1}>Order #{shortOrderId(order.id)}</Text>
          <Pill
            text={statusLabel(order.status)}
            tone={(STATUS_LABELS[order.status] || STATUS_LABELS.new).tone}
          />
        </View>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('section_status')}</Text>
          {isTrader ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {STATUS_FLOW.map((s) => {
                const active = s === order.status;
                return (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setOrderStatus(order.id, s)}
                    style={[
                      styles.statusChip,
                      { backgroundColor: active ? colors.text : colors.card },
                    ]}
                  >
                    <Text style={{ fontSize: 12, color: active ? colors.card : colors.textSecondary }}>
                      {statusLabel(s)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={type.body}>{statusLabel(order.status)}</Text>
          )}
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('section_loading')}</Text>
          {order.farmerLines.map((line, i) => (
            <StepRow
              key={line.farmerId}
              label={farmerName(line.farmerId)}
              sub={
                (line.weighings.length
                  ? `${tot.farmerTotals[i].pieces} pc · ${tot.farmerTotals[i].weightKg} kg · avg ${tot.farmerTotals[i].avgWeight.toFixed(2)} kg · ₹${line.rate}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`
                  : `Wajan record nahi hua · ₹${line.rate}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`) +
                (line.expectedWeightKg ? ` · expected ~${line.expectedWeightKg} kg` : '')
              }
              done={line.weighings.length > 0}
              onPress={() =>
                navigation.navigate('LoadingWeighing', { orderId: order.id, lineIndex: i })
              }
            />
          ))}
        </Card>

        <Card>
          <StepRow
            label={t('section_vehicle')}
            sub={
              order.vehicle.vehicleNumber
                ? `${order.vehicle.vehicleNumber} · ${order.vehicle.totalKm} km`
                : 'Gadi ki jankari set nahi hui'
            }
            done={!!order.vehicle.vehicleNumber || order.vehicle.totalKm > 0}
            onPress={() => navigation.navigate('Vehicle', { orderId: order.id })}
          />
        </Card>

        <Card>
          <StepRow
            label={t('section_expenses')}
            sub={`${order.expenses.length} entries · ₹${tot.expenseTotal.toLocaleString('en-IN')}`}
            done={order.expenses.length > 0}
            onPress={() => navigation.navigate('Expenses', { orderId: order.id })}
          />
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('section_unloading')}</Text>
          {order.customerLines.map((line, i) => (
            <StepRow
              key={line.customerId}
              label={customerName(line.customerId)}
              sub={
                (line.weighings.length
                  ? `${tot.customerTotals[i].pieces} pc · ${tot.customerTotals[i].weightKg} kg · due ₹${tot.customerTotals[i].due.toLocaleString('en-IN')} · ₹${line.rate}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`
                  : `Wajan record nahi hua · ₹${line.rate}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`) +
                (line.expectedWeightKg ? ` · expected ~${line.expectedWeightKg} kg` : '')
              }
              done={line.weighings.length > 0}
              onPress={() =>
                navigation.navigate('DeliveryWeighing', { orderId: order.id, lineIndex: i })
              }
            />
          ))}
        </Card>

        {isTrader ? (
          <Card>
            <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('section_profit')}</Text>
            <Row label={t('row_pickupWeight')} value={`${tot.pickupWeight} kg`} />
            <Row label={t('row_deliveryWeight')} value={`${tot.deliveryWeight} kg`} />
            <Row
              label={t('row_shortage')}
              value={`${tot.shortageKg.toFixed(1)} kg (${tot.shortagePct.toFixed(1)}%) · ~₹${tot.shortageValue.toFixed(0)}`}
              valueColor={tot.shortagePct > 5 ? colors.danger : colors.textSecondary}
            />
            <View style={styles.divider} />
            <Row
              label={tot.grossProfit >= 0 ? t('row_grossProfit') : t('row_grossLoss')}
              value={`₹${Math.abs(tot.grossProfit).toLocaleString('en-IN')}`}
            />
            <Row
              label={tot.netProfit >= 0 ? t('row_netProfit') : t('row_netLoss')}
              value={`₹${Math.abs(tot.netProfit).toLocaleString('en-IN')}`}
              valueColor={tot.netProfit >= 0 ? colors.success : colors.danger}
              bold
            />
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, valueColor, bold }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[type.body, { color: colors.textSecondary }]}>{label}</Text>
      <Text
        style={[
          type.body,
          bold && { fontWeight: '700' },
          valueColor && { color: valueColor },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8 },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.success, borderColor: colors.success },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
});
