import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, StatBox, ScreenHeader, DateField } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { shortOrderId } from '../utils/format';

export default function SummaryScreen() {
  const { orders, overallSummary, orderTotals, t } = useApp();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const s = overallSummary(dateFrom || undefined, dateTo || undefined);
  const filteredOrders = orders.filter((o) => {
    if (dateFrom && o.date < dateFrom) return false;
    if (dateTo && o.date > dateTo) return false;
    return true;
  });
  const totalKm = filteredOrders.reduce((a, o) => a + Number(o.vehicle.totalKm || 0), 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('summary_title')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('summary_dateRange')}</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <DateField label="Se" value={dateFrom} onChange={setDateFrom} placeholder="Start date" />
            </View>
            <View style={{ flex: 1 }}>
              <DateField label="Tak" value={dateTo} onChange={setDateTo} placeholder="End date" />
            </View>
          </View>
          {(dateFrom || dateTo) && (
            <TouchableOpacity
              onPress={() => {
                setDateFrom('');
                setDateTo('');
              }}
            >
              <Text style={styles.clearLink}>Clear filter</Text>
            </TouchableOpacity>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox label={t('row_totalLoad')} value={`${s.deliveryWeight} kg`} />
          <StatBox label={t('row_totalKm')} value={`${totalKm} km`} />
        </View>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('summary_purchaseVsSale')}</Text>
          <Row label={t('row_purchaseCost')} value={s.purchaseCost} />
          <Row label={t('row_saleRevenue')} value={s.saleRevenue} />
          <Row label={t('row_customerDue')} value={s.customerDue} tone="danger" />
          <Row label={t('row_farmerDue')} value={s.farmerDue} tone="danger" />
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('summary_expenseBreakdown')}</Text>
          <Row label={t('row_vehicleCost')} value={s.vehicleCost} />
          <Row label={t('row_expenseTotal')} value={s.expenseTotal} />
        </Card>

        <Card>
          <Row
            label={s.grossProfit >= 0 ? t('row_grossProfit') : t('row_grossLoss')}
            value={Math.abs(s.grossProfit)}
            tone={s.grossProfit >= 0 ? 'success' : 'danger'}
          />
          <View style={styles.divider} />
          <Row
            label={s.netProfit >= 0 ? t('row_netProfit') : t('row_netLoss')}
            value={Math.abs(s.netProfit)}
            tone={s.netProfit >= 0 ? 'success' : 'danger'}
            bold
          />
        </Card>

        <Text style={[type.h2, { marginTop: spacing.sm }]}>{t('summary_orderWise')} ({filteredOrders.length})</Text>
        {filteredOrders.map((o) => {
          const tot = orderTotals(o);
          return (
            <Card key={o.id} style={{ marginBottom: 0 }}>
              <View style={styles.rowBetween}>
                <Text style={type.body}>Order #{shortOrderId(o.id)} · {o.date}</Text>
                <Text
                  style={{
                    fontWeight: '600',
                    color: tot.netProfit >= 0 ? colors.success : colors.danger,
                  }}
                >
                  {tot.netProfit >= 0 ? '+' : '-'}
                  {'₹'}
                  {Math.abs(tot.netProfit).toLocaleString('en-IN')}
                </Text>
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, tone, bold }) {
  const color = tone === 'danger' ? colors.danger : tone === 'success' ? colors.success : colors.text;
  return (
    <View style={styles.rowBetween}>
      <Text style={{ fontSize: 13, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: bold ? 16 : 13, fontWeight: bold ? '700' : '600', color }}>
        {'₹'}
        {value.toLocaleString('en-IN')}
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
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 6 },
  clearLink: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: spacing.xs },
});
