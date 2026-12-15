import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import { Card, ScreenHeader, LabeledInput } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { useApp } from '../context/AppContext';

// Saved estimates are purely a device-local scratchpad — never synced to
// Supabase, since they're hypothetical "what-if" numbers, not real trade
// data. Capped so the list can't grow forever on a phone that's never
// cleared.
const HISTORY_KEY = 'profitEstimatorHistory';
const MAX_HISTORY = 50;

// Quick "what-if" estimate — no order is created or saved, purely a
// scratchpad for a trader deciding whether a trip is worth taking before
// they commit to it. Every input is both a slider (fast, rough) and a
// text field (exact), kept in sync.
//
// Math: shortage is modelled as a pure loss (the farmer is paid for the
// full loading weight regardless, so that weight's cost is sunk) rather
// than just "less weight to apply the margin to" — that's why Purchase
// Rate exists as its own input instead of folding into Rate Difference.
//   loadingWeightKg entered directly in kg
//   deliveryWeightKg (= unloading weight) = loadingWeightKg - shortageKg
//   unloadingRate      = purchaseRate + rateDifference
//   loadingTotal        = loadingWeightKg × purchaseRate   (paid to farmer)
//   unloadingTotal       = deliveryWeightKg × unloadingRate (from customer)
//   netProfit          = unloadingTotal - loadingTotal - routeExpense
// (shortageLoss shown separately is just unloadingTotal/loadingTotal's
// shortage-driven component restated in isolation — same net result.)
// Kilometer is reference-only (shows an effective ₹/km), it doesn't feed
// the profit formula — Route Expense is whatever the trader actually
// expects to spend.
function SliderField({ label, value, onChange, min, max, step, suffix }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <LabeledInput
        label={label}
        value={value}
        onChangeText={(v) => {
          if (/^-?\d*\.?\d*$/.test(v)) onChange(v);
        }}
        keyboardType="numeric"
      />
      <Slider
        value={Number(value) || 0}
        onValueChange={(v) => onChange(String(Math.round(v / step) * step))}
        minimumValue={min}
        maximumValue={max}
        step={step}
        minimumTrackTintColor={colors.accent}
        thumbTintColor={colors.accent}
      />
      <View style={styles.sliderEnds}>
        <Text style={styles.sliderEndText}>{`${min}${suffix || ''}`}</Text>
        <Text style={styles.sliderEndText}>{`${max}${suffix || ''}`}</Text>
      </View>
    </View>
  );
}

function ResultRow({ label, value, bold, tone }) {
  const color = tone === 'danger' ? colors.danger : tone === 'success' ? colors.success : colors.text;
  return (
    <View style={styles.resultRow}>
      <Text style={[type.small, bold && { fontSize: 14, fontWeight: '700', color: colors.text }]}>{label}</Text>
      <Text style={{ fontSize: bold ? 17 : 13, fontWeight: bold ? '700' : '600', color }}>{value}</Text>
    </View>
  );
}

export default function OrderCalculatorScreen() {
  const { t } = useApp();
  const [loadingKg, setLoadingKg] = useState('100');
  const [shortagePct, setShortagePct] = useState('2');
  const [rateDiff, setRateDiff] = useState('10');
  const [purchaseRate, setPurchaseRate] = useState('90');
  const [km, setKm] = useState('100');
  // Route expense is a running list (diesel, toll, labour, ...) rather
  // than one lump number — totalled below for the profit math. A single
  // fixed entry row (not editable list rows) means the fields the trader
  // types into never move down the screen as the list grows, so the
  // keyboard never ends up covering them.
  const [expenses, setExpenses] = useState([{ id: 1, label: 'Diesel/Toll', amount: '2000' }]);
  const [newExpenseLabel, setNewExpenseLabel] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState('');

  const addExpense = () => {
    if (!newExpenseAmount) return;
    setExpenses((prev) => [...prev, { id: Date.now(), label: newExpenseLabel, amount: newExpenseAmount }]);
    setNewExpenseLabel('');
    setNewExpenseAmount('');
  };
  const removeExpense = (id) => setExpenses((prev) => prev.filter((e) => e.id !== id));
  const routeExpenseTotal = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(HISTORY_KEY)
      .then((raw) => {
        if (raw) setHistory(JSON.parse(raw));
      })
      .catch(() => {});
  }, []);

  const persistHistory = (next) => {
    setHistory(next);
    AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
  };

  const saveEstimate = () => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      savedAt: Date.now(),
      loadingKg,
      purchaseRate,
      shortagePct,
      rateDiff,
      km,
      expenses,
      netProfit,
    };
    persistHistory([entry, ...history].slice(0, MAX_HISTORY));
    Alert.alert(t('calc_estimateSaved'));
  };

  const loadEstimate = (entry) => {
    setLoadingKg(entry.loadingKg);
    setPurchaseRate(entry.purchaseRate);
    setShortagePct(entry.shortagePct);
    setRateDiff(entry.rateDiff);
    setKm(entry.km);
    setExpenses(entry.expenses);
    setHistoryOpen(false);
  };

  const deleteEstimate = (id) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => persistHistory(history.filter((h) => h.id !== id)) },
    ]);
  };

  const loadingWeightKg = Number(loadingKg || 0);
  const shortageKg = loadingWeightKg * (Number(shortagePct || 0) / 100);
  const deliveryWeightKg = Math.max(0, loadingWeightKg - shortageKg);
  // Loading/Unloading totals are the same math as marginOnDelivered minus
  // shortageLoss below, just spelled out explicitly (what was paid to the
  // farmer vs what's collected from the customer) since that's easier for
  // a trader to sanity-check than an abstract "margin" number.
  const unloadingRate = Number(purchaseRate || 0) + Number(rateDiff || 0);
  const loadingTotal = loadingWeightKg * Number(purchaseRate || 0);
  const unloadingTotal = deliveryWeightKg * unloadingRate;
  const grossProfit = unloadingTotal - loadingTotal;
  const netProfit = grossProfit - routeExpenseTotal;
  const perKmExpense = Number(km) > 0 ? routeExpenseTotal / Number(km) : 0;

  const rupee = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('calc_title')} />
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        extraScrollHeight={20}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[type.small, { color: colors.textSecondary, flex: 1 }]}>{t('calc_subtitle')}</Text>
          <TouchableOpacity onPress={() => setHistoryOpen((v) => !v)}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>
              {historyOpen ? t('calc_hideHistory') : `${t('calc_showHistory')} (${history.length})`}
            </Text>
          </TouchableOpacity>
        </View>

        {historyOpen ? (
          <Card>
            {history.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t('calc_noHistory')}</Text>
            ) : (
              history.map((h) => (
                <View key={h.id} style={styles.historyRow}>
                  <TouchableOpacity onPress={() => loadEstimate(h)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[type.small, { fontWeight: '600' }]}>
                        {new Date(h.savedAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                      <Text style={[type.small, { color: colors.textMuted }]}>
                        {`${h.loadingKg} kg @ ₹${h.purchaseRate}`}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: Number(h.netProfit) >= 0 ? colors.success : colors.danger,
                        marginRight: spacing.sm,
                      }}
                    >
                      {`${Number(h.netProfit) >= 0 ? '▲' : '▼'} ${rupee(Math.abs(h.netProfit))}`}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteEstimate(h.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '700' }}>{'✕'}</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </Card>
        ) : null}

        <Card>
          <SliderField
            label={t('calc_loadingKg')}
            value={loadingKg}
            onChange={setLoadingKg}
            min={50}
            max={5000}
            step={50}
            suffix=" kg"
          />
          <SliderField
            label={t('calc_purchaseRate')}
            value={purchaseRate}
            onChange={setPurchaseRate}
            min={20}
            max={200}
            step={1}
          />
          <SliderField
            label={t('calc_shortagePct')}
            value={shortagePct}
            onChange={setShortagePct}
            min={0}
            max={20}
            step={0.5}
            suffix="%"
          />
          <SliderField
            label={t('calc_rateDiff')}
            value={rateDiff}
            onChange={setRateDiff}
            min={-20}
            max={50}
            step={0.5}
          />
          <SliderField label={t('calc_km')} value={km} onChange={setKm} min={0} max={1000} step={10} />

          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('calc_routeExpense')}</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label={t('calc_expenseLabel')}
                value={newExpenseLabel}
                onChangeText={setNewExpenseLabel}
                placeholder={t('calc_expenseLabelHint')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label={t('calc_expenseAmount')}
                value={newExpenseAmount}
                onChangeText={(v) => {
                  if (/^\d*\.?\d*$/.test(v)) setNewExpenseAmount(v);
                }}
                keyboardType="numeric"
                returnKeyType="done"
                onSubmitEditing={addExpense}
              />
            </View>
          </View>
          <TouchableOpacity onPress={addExpense} style={{ marginBottom: spacing.sm }}>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>{`+ ${t('calc_addExpense')}`}</Text>
          </TouchableOpacity>

          {expenses.map((e) => (
            <View key={e.id} style={styles.expenseRow}>
              <Text style={[type.small, { flex: 1 }]} numberOfLines={1}>
                {e.label || t('calc_expenseLabelHint')}
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text, marginRight: spacing.sm }}>
                {`₹${Number(e.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </Text>
              <TouchableOpacity onPress={() => removeExpense(e.id)}>
                <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '700' }}>{'✕'}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('calc_resultTitle')}</Text>
          <ResultRow label={t('calc_loadingWeight')} value={`${loadingWeightKg.toFixed(3)} kg`} />
          <ResultRow label={t('calc_shortageWeight')} value={`${shortageKg.toFixed(3)} kg`} />
          <ResultRow label={t('calc_deliveryWeight')} value={`${deliveryWeightKg.toFixed(3)} kg`} />
          <View style={styles.divider} />
          <ResultRow label={t('calc_loadingTotal')} value={rupee(loadingTotal)} />
          <ResultRow label={t('calc_unloadingRate')} value={`₹${unloadingRate.toFixed(2)}/kg`} />
          <ResultRow label={t('calc_unloadingTotal')} value={rupee(unloadingTotal)} />
          <View style={styles.divider} />
          <ResultRow
            label={t('calc_grossProfit')}
            value={rupee(grossProfit)}
            tone={grossProfit >= 0 ? 'success' : 'danger'}
          />
          <ResultRow label={t('calc_routeExpenseLabel')} value={`- ${rupee(routeExpenseTotal)}`} tone="danger" />
          {Number(km) > 0 ? (
            <Text style={[type.small, { color: colors.textMuted, marginTop: 2 }]}>
              {`${t('calc_perKm')}: ₹${perKmExpense.toFixed(2)}/km (${km} km)`}
            </Text>
          ) : null}
          <View style={styles.divider} />
          <ResultRow
            label={netProfit >= 0 ? t('calc_expectedProfit') : t('calc_expectedLoss')}
            value={rupee(Math.abs(netProfit))}
            bold
            tone={netProfit >= 0 ? 'success' : 'danger'}
          />
          <TouchableOpacity onPress={saveEstimate} style={styles.saveBtn}>
            <Text style={styles.saveBtnText}>{`💾 ${t('calc_saveEstimate')}`}</Text>
          </TouchableOpacity>
        </Card>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sliderEnds: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  sliderEndText: { fontSize: 10, color: colors.textMuted },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  saveBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
