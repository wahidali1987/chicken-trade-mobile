import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, LabeledInput, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';

// Dedicated full-screen entry for repeated scale readings (dhaar) — split
// out of Loading/Delivery Weighing so adding the 10th reading doesn't mean
// scrolling past a growing list every time. Inputs stay pinned above the
// list, and Pieces re-focuses itself after each add for fast back-to-back
// entry. Shared by both farmer (side='farmer') and customer
// (side='customer') lines since the add/remove/list logic is identical.
//
// Always scoped to ONE group — the main/parent party when opened from its
// own card (no `initialSubFarmerId`), or one specific sub-farmer/
// sub-customer when opened from that group's own card (Loading/Delivery
// Weighing now gives every group its own card, so there's no shared
// multi-group screen with a tab switcher any more): only that group's own
// readings show here, new ones are always tagged to it, and the header
// shows ITS OWN name and rate — never the other groups on this line.
export default function AddReadingScreen({ route }) {
  const { orderId, lineIndex, side, initialSubFarmerId } = route.params;
  const { orders, farmers, customers, addWeighing, removeWeighing, lineTotals, birdTypeLabel, isReadOnly, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const line = side === 'farmer' ? order.farmerLines[lineIndex] : order.customerLines[lineIndex];
  const party =
    side === 'farmer'
      ? farmers.find((f) => f.id === line.farmerId)
      : customers.find((c) => c.id === line.customerId);
  const isLocked = order.status === 'settled' || isReadOnly;
  const isPieceRate = line.rateUnit === 'piece';

  // The one group this screen is locked to for its whole lifetime — never
  // changes, so every reading added here always lands in the same group
  // it was opened for.
  const groupId = initialSubFarmerId ?? null;
  const subParties = (side === 'farmer' ? line.subFarmers : line.subCustomers) || [];
  const activeSubParty = groupId ? subParties.find((sp) => sp.id === groupId) : null;
  const groupName = activeSubParty?.name || party?.name;
  const groupRate = activeSubParty && Number(activeSubParty.rate) > 0 ? Number(activeSubParty.rate) : Number(line.rate || 0);
  const groupBirdType = activeSubParty?.birdType || line.birdType || order.birdType;

  // Only this group's own readings — never another group's, even though
  // they all physically live in the same line.weighings array.
  const groupWeighings = line.weighings.filter((w) => (w.subFarmerId || null) === groupId);
  const groupLine = {
    ...line,
    weighings: groupWeighings,
    rate: groupRate,
    weakPieces: activeSubParty ? Number(activeSubParty.weakPieces || 0) : Number(line.weakPieces || 0),
    weakWeightKg: activeSubParty ? Number(activeSubParty.weakWeightKg || 0) : Number(line.weakWeightKg || 0),
    weakRate: activeSubParty ? Number(activeSubParty.weakRate || 0) : Number(line.weakRate || 0),
  };
  const totals = lineTotals(groupLine, { additiveWeak: true });

  const [pieces, setPieces] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [note, setNote] = useState('');
  // The numeric keypad has no "-" key, so a correction (lame bird found,
  // a reading entered wrong, etc.) can't just be typed as a negative
  // number — this toggle flips the sign of whatever's typed instead, and
  // a "minus" reading subtracts from the running total the same way an
  // "add" reading adds to it (lineTotals just sums w.pieces/w.weightKg).
  const [mode, setMode] = useState('add');
  const piecesRef = useRef(null);
  const weightRef = useRef(null);

  useEffect(() => {
    if (!isLocked) piecesRef.current?.focus();
  }, [isLocked]);

  const addReading = () => {
    if (isLocked) return;
    if (!pieces || (!isPieceRate && !weightKg)) {
      Alert.alert(isPieceRate ? 'Pieces bharein' : 'Pieces aur wajan dono bharein');
      return;
    }
    const sign = mode === 'minus' ? -1 : 1;
    addWeighing(orderId, side, lineIndex, {
      pieces: sign * Number(pieces),
      weightKg: sign * Number(weightKg || 0),
      subFarmerId: groupId || undefined,
      note: mode === 'minus' && note.trim() ? note.trim() : undefined,
    });
    setPieces('');
    setWeightKg('');
    setNote('');
    setMode('add');
    piecesRef.current?.focus();
  };

  const confirmRemoveReading = (weighingId) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => removeWeighing(orderId, side, lineIndex, weighingId) },
    ]);
  };

  const orderedReadings = groupWeighings.map((w, i) => ({ w, i })).reverse();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Text style={type.h2}>{groupName}</Text>
        <Text style={[type.small, { marginTop: 2, color: colors.text, fontWeight: '600' }]}>
          {`₹${groupRate.toFixed(2)}/${isPieceRate ? 'piece' : 'kg'}${groupBirdType ? ` · ${birdTypeLabel(groupBirdType)}` : ''}`}
        </Text>
        <Text style={[type.small, { marginTop: 2 }]}>
          {/* Weight is optional for a piece-rate group and often never
              entered — showing "0.000 kg · Avg 0.000 kg" there looked
              broken, so it's only shown when there actually is a weight
              (always, for a kg-rate group; only if entered, for a
              piece-rate one). */}
          {`${totals.pieces} pc${
            !isPieceRate || totals.weightKg > 0
              ? ` · ${Number(totals.weightKg || 0).toFixed(3)} kg · Avg ${totals.avgWeight.toFixed(3)} kg`
              : ''
          }`}
        </Text>
      </View>

      {!isLocked ? (
        <Card style={{ marginHorizontal: spacing.lg, marginTop: spacing.sm, marginBottom: 0 }}>
          <View style={{ marginBottom: spacing.sm }}>
            <ChoiceChips
              options={[t('reading_modeAdd'), t('reading_modeMinus')]}
              value={mode === 'minus' ? t('reading_modeMinus') : t('reading_modeAdd')}
              onChange={(v) => setMode(v === t('reading_modeMinus') ? 'minus' : 'add')}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                ref={piecesRef}
                label={t('field_pieces')}
                value={pieces}
                onChangeText={setPieces}
                keyboardType="numeric"
                returnKeyType="next"
                onSubmitEditing={() => weightRef.current?.focus()}
              />
            </View>
            <View style={{ flex: 1 }}>
              <LabeledInput
                ref={weightRef}
                label={isPieceRate ? `${t('field_weightKg')} (optional)` : t('field_weightKg')}
                value={weightKg}
                onChangeText={setWeightKg}
                keyboardType="numeric"
                returnKeyType="done"
                onSubmitEditing={addReading}
              />
            </View>
          </View>
          {mode === 'minus' ? (
            <LabeledInput
              label={t('reading_minusNote')}
              value={note}
              onChangeText={setNote}
              placeholder={t('reading_minusNoteHint')}
            />
          ) : null}
          <TouchableOpacity
            onPress={addReading}
            style={[styles.addBtn, mode === 'minus' && { backgroundColor: colors.danger }]}
          >
            <Text style={styles.addBtnText}>{mode === 'minus' ? t('reading_minusReading') : t('btn_addReading')}</Text>
          </TouchableOpacity>
        </Card>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
      >
        {orderedReadings.length === 0 ? (
          <Text style={[type.small, { marginTop: spacing.sm }]}>{t('label_noReadingsYet')}</Text>
        ) : (
          orderedReadings.map(({ w, i }) => (
            <View key={w.id ?? i} style={styles.readingRowWrap}>
              <View style={styles.readingRow}>
                <Text style={type.small}>{i + 1}</Text>
                <Text style={[type.body, w.pieces < 0 && { color: colors.danger, fontWeight: '700' }]}>{w.pieces} pc</Text>
                {!isPieceRate || Number(w.weightKg || 0) !== 0 ? (
                  <Text style={[type.body, w.weightKg < 0 && { color: colors.danger, fontWeight: '700' }]}>
                    {Number(w.weightKg || 0).toFixed(3)} kg
                  </Text>
                ) : null}
                {w.createdAt ? (
                  <Text style={[type.small, { color: colors.textMuted }]}>
                    {new Date(w.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                ) : null}
                {!isLocked ? (
                  <TouchableOpacity
                    style={{ marginLeft: 'auto' }}
                    onPress={() => confirmRemoveReading(w.id)}
                  >
                    <Text style={{ color: colors.danger, fontSize: 12 }}>{t('btn_remove')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {w.note ? (
                <Text style={[type.small, { color: colors.danger, fontStyle: 'italic', marginTop: 1 }]}>
                  {`✎ ${w.note}`}
                </Text>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  readingRowWrap: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  readingRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  addBtn: {
    marginTop: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
