import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, StatBox, ScreenHeader, DateField, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { shortOrderId } from '../utils/format';

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Preset date ranges instead of always starting from a blank From/To —
// "this month so far" is what a trader wants to see by default, with
// the full custom picker only a tap away for anything else.
const DATE_PRESETS = ['currentMonth', 'lastMonth', 'last6Months', 'custom'];
function presetRange(preset) {
  const now = new Date();
  if (preset === 'currentMonth') {
    return { from: fmtDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: fmtDate(now) };
  }
  if (preset === 'lastMonth') {
    return {
      from: fmtDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: fmtDate(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }
  if (preset === 'last6Months') {
    return { from: fmtDate(new Date(now.getFullYear(), now.getMonth() - 5, 1)), to: fmtDate(now) };
  }
  return null; // custom — trader picks their own from/to
}

export default function SummaryScreen({ navigation }) {
  const { orders, overallSummary, orderTotals, t } = useApp();
  const [datePreset, setDatePreset] = useState('currentMonth');
  const initialRange = presetRange('currentMonth');
  const [dateFrom, setDateFrom] = useState(initialRange.from);
  const [dateTo, setDateTo] = useState(initialRange.to);

  const selectPreset = (preset) => {
    setDatePreset(preset);
    const range = presetRange(preset);
    if (range) {
      setDateFrom(range.from);
      setDateTo(range.to);
    }
  };

  const s = overallSummary(dateFrom || undefined, dateTo || undefined);

  // Single from-date (no to-date) means "that exact day only", not "from
  // that day onward" — matches how a trader thinks about a single day's
  // orders vs. a range.
  const filteredOrders = orders.filter((o) => {
    if (o.archived) return false;
    if (dateFrom && dateTo) {
      if (o.date < dateFrom || o.date > dateTo) return false;
    } else if (dateFrom) {
      if (o.date !== dateFrom) return false;
    }
    return true;
  });
  const totalKm = filteredOrders.reduce((a, o) => a + Number(o.vehicle.totalKm || 0), 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('summary_title')} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        showsVerticalScrollIndicator={false}
      >
        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('summary_dateRange')}</Text>
          <ChoiceChips
            options={DATE_PRESETS.map((p) => t(`summary_preset_${p}`))}
            value={t(`summary_preset_${datePreset}`)}
            onChange={(label) => {
              const preset = DATE_PRESETS.find((p) => t(`summary_preset_${p}`) === label);
              if (preset) selectPreset(preset);
            }}
          />
          {datePreset === 'custom' ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <DateField
                  label={t('field_from')}
                  value={dateFrom}
                  onChange={(d) => {
                    setDateFrom(d);
                    if (dateTo && d > dateTo) setDateTo('');
                  }}
                  placeholder="Start date"
                />
              </View>
              <View style={{ flex: 1 }}>
                <DateField
                  label={t('field_to')}
                  value={dateTo}
                  onChange={setDateTo}
                  placeholder="End date"
                  disabled={!dateFrom}
                  minimumDate={dateFrom}
                />
              </View>
            </View>
          ) : (
            <Text style={[type.small, { color: colors.textMuted, marginTop: spacing.xs }]}>
              {dateFrom} – {dateTo}
            </Text>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox label={t('row_totalLoad')} value={`${Number(s.deliveryWeight || 0).toFixed(3)} kg`} />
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
            <TouchableOpacity key={o.id} onPress={() => navigation.navigate('OrderDetail', { orderId: o.id })}>
              <Card style={{ marginBottom: 0 }}>
                <View style={styles.rowBetween}>
                  <Text style={type.body}>
                    Order #{shortOrderId(o.id)} ·{' '}
                    <Text style={{ color: colors.accent, fontWeight: '700' }}>{o.date}</Text>
                  </Text>
                  <Text
                    style={{
                      fontWeight: '600',
                      color: tot.netProfit >= 0 ? colors.success : colors.danger,
                    }}
                  >
                    {tot.netProfit >= 0 ? '+' : '-'}
                    {'₹'}
                    {Math.abs(tot.netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </View>
              </Card>
            </TouchableOpacity>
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
        {Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
});
