import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, LabeledInput } from '../components/UI';
import { colors, spacing, type } from '../theme';

// Dedicated full-screen entry for lame/weak-bird batches — same shape as
// AddReadingScreen's normal-reading entry (pinned inputs above a running
// list), but each entry also carries its OWN rate, since a trader can sell
// lame birds from the very same party to more than one buyer at more than
// one rate. Batches are stored as `weakBatches` on the line or sub-party
// (see AppContext's resolveWeakBatches) — an order saved before this
// existed only has the old single weakPieces/weakWeightKg/weakRate, folded
// in here as a single "legacy" batch so it shows up and edits in place.
//
// Always scoped to ONE group — the main/parent party when opened from its
// own card (no `initialSubFarmerId`), or one specific sub-farmer/
// sub-customer when opened from that group's own card — same convention
// as AddReadingScreen.
export default function AddLameReadingScreen({ route }) {
  const { orderId, lineIndex, side, initialSubFarmerId } = route.params;
  const { orders, farmers, customers, updateOrder, updateSubParty, birdTypeLabel, isReadOnly, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const line = side === 'farmer' ? order.farmerLines[lineIndex] : order.customerLines[lineIndex];
  const party =
    side === 'farmer'
      ? farmers.find((f) => f.id === line.farmerId)
      : customers.find((c) => c.id === line.customerId);
  const isLocked = order.status === 'settled' || isReadOnly;
  const isPieceRate = line.rateUnit === 'piece';

  const groupId = initialSubFarmerId ?? null;
  const subParties = (side === 'farmer' ? line.subFarmers : line.subCustomers) || [];
  const activeSubParty = groupId ? subParties.find((sp) => sp.id === groupId) : null;
  const groupName = activeSubParty?.name || party?.name;
  const groupRate = activeSubParty && Number(activeSubParty.rate) > 0 ? Number(activeSubParty.rate) : Number(line.rate || 0);
  const groupBirdType = activeSubParty?.birdType || line.birdType || order.birdType;

  // The one entity (main line, or this one sub-party) this screen's
  // batches belong to — resolved fresh on every render from `order`, so a
  // save immediately reflects back here.
  const entity = activeSubParty || line;
  const batches =
    Array.isArray(entity.weakBatches) && entity.weakBatches.length > 0
      ? entity.weakBatches
      : Number(entity.weakPieces || 0) > 0 || Number(entity.weakWeightKg || 0) > 0
        ? [{ id: 'legacy', pieces: Number(entity.weakPieces || 0), weightKg: Number(entity.weakWeightKg || 0), rate: Number(entity.weakRate || 0), createdAt: entity.updatedAt }]
        : [];

  const totalPieces = batches.reduce((s, b) => s + Number(b.pieces || 0), 0);
  const totalWeightKg = batches.reduce((s, b) => s + Number(b.weightKg || 0), 0);
  const totalAmount = batches.reduce((s, b) => s + (isPieceRate ? Number(b.pieces || 0) : Number(b.weightKg || 0)) * Number(b.rate || 0), 0);

  const [pieces, setPieces] = useState('');
  const [weightKg, setWeightKg] = useState('');
  // Left blank on purpose — a lame batch is almost always priced lower
  // than the fresh rate, so pre-filling with groupRate would just be
  // wrong more often than not; the trader types the actual lame rate.
  const [rate, setRate] = useState('');
  const piecesRef = useRef(null);
  const weightRef = useRef(null);
  const rateRef = useRef(null);

  useEffect(() => {
    if (!isLocked) piecesRef.current?.focus();
  }, [isLocked]);

  const saveBatches = (nextBatches) => {
    if (activeSubParty) {
      updateSubParty(orderId, side, lineIndex, activeSubParty.id, { weakBatches: nextBatches });
      return;
    }
    const key = side === 'farmer' ? 'farmerLines' : 'customerLines';
    updateOrder(orderId, (o) => {
      const lines = [...o[key]];
      lines[lineIndex] = { ...lines[lineIndex], weakBatches: nextBatches, weakPieces: 0, weakWeightKg: 0, weakRate: 0 };
      return { [key]: lines };
    });
  };

  const addBatch = () => {
    if (isLocked) return;
    if (!pieces && !weightKg) {
      Alert.alert(isPieceRate ? 'Pieces bharein' : 'Pieces ya wajan bharein');
      return;
    }
    saveBatches([
      ...batches,
      {
        id: `wb-${Date.now()}`,
        pieces: Number(pieces || 0),
        weightKg: Number(weightKg || 0),
        rate: Number(rate || 0),
        createdAt: new Date().toISOString(),
      },
    ]);
    setPieces('');
    setWeightKg('');
    piecesRef.current?.focus();
  };

  const confirmRemoveBatch = (batchId) => {
    Alert.alert(t('reading_removeConfirmTitle'), t('reading_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => saveBatches(batches.filter((b) => b.id !== batchId)) },
    ]);
  };

  const orderedBatches = batches.map((b, i) => ({ b, i })).reverse();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Text style={type.h2}>{groupName}</Text>
        {/* Fresh bird's own rate doesn't apply here — every lame batch
            carries its OWN rate (entered below), so showing the fresh
            rate under the name was misleading. */}
        <Text style={[type.small, { marginTop: 2, color: colors.text, fontWeight: '600' }]}>
          {groupBirdType ? birdTypeLabel(groupBirdType) : ''}
        </Text>
        <Text style={[type.small, { marginTop: 2 }]}>
          {`${totalPieces} pc${
            !isPieceRate || totalWeightKg > 0 ? ` · ${Number(totalWeightKg || 0).toFixed(3)} kg` : ''
          } = ₹${totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
        </Text>
      </View>

      {!isLocked ? (
        <Card style={{ marginHorizontal: spacing.lg, marginTop: spacing.sm, marginBottom: 0 }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                ref={piecesRef}
                label={t('field_pieces')}
                value={pieces}
                onChangeText={setPieces}
                keyboardType="numeric"
                returnKeyType="next"
                onSubmitEditing={() => (isPieceRate ? rateRef : weightRef).current?.focus()}
              />
            </View>
            {/* Weight doesn't apply to a piece-rate party — hide the input
                entirely instead of showing a box that's never used. */}
            {!isPieceRate ? (
              <View style={{ flex: 1 }}>
                <LabeledInput
                  ref={weightRef}
                  label={t('field_weightKg')}
                  value={weightKg}
                  onChangeText={setWeightKg}
                  keyboardType="numeric"
                  returnKeyType="next"
                  onSubmitEditing={() => rateRef.current?.focus()}
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <LabeledInput
                ref={rateRef}
                label={t('field_weakRate')}
                value={rate}
                onChangeText={setRate}
                keyboardType="numeric"
                returnKeyType="done"
                onSubmitEditing={addBatch}
              />
            </View>
          </View>
          <TouchableOpacity onPress={addBatch} style={styles.addBtn}>
            <Text style={styles.addBtnText}>{t('btn_addReading')}</Text>
          </TouchableOpacity>
        </Card>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
      >
        {orderedBatches.length === 0 ? (
          <Text style={[type.small, { marginTop: spacing.sm }]}>{t('label_noReadingsYet')}</Text>
        ) : (
          orderedBatches.map(({ b, i }) => {
            const amount = (isPieceRate ? Number(b.pieces || 0) : Number(b.weightKg || 0)) * Number(b.rate || 0);
            return (
              <View key={b.id ?? i} style={styles.readingRowWrap}>
                <View style={styles.readingRow}>
                  <Text style={type.small}>{i + 1}</Text>
                  <Text style={type.body}>{b.pieces} pc</Text>
                  {!isPieceRate || Number(b.weightKg || 0) !== 0 ? (
                    <Text style={type.body}>{Number(b.weightKg || 0).toFixed(3)} kg</Text>
                  ) : null}
                  <Text style={[type.body, { color: colors.textSecondary }]}>
                    {`₹${Number(b.rate || 0).toFixed(2)} = ₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </Text>
                  {!isLocked ? (
                    <TouchableOpacity style={{ marginLeft: 'auto' }} onPress={() => confirmRemoveBatch(b.id)}>
                      <Text style={{ color: colors.danger, fontSize: 12 }}>{t('btn_remove')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })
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
