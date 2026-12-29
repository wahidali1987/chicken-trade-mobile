import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips, MultiPhotoField, PdfExportRow } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { pickDharaPhoto } from '../utils/photoPicker';
import { generateMultiPartyPdf } from '../utils/orderPdf';

export default function LoadingWeighingScreen({ route, navigation }) {
  const { orderId, lineIndex } = route.params;
  const {
    orders,
    farmers,
    updateOrder,
    lineTotals,
    subFarmerTotals,
    addSubParty,
    updateSubParty,
    removeSubParty,
    birdTypes,
    birdTypeLabel,
    staffVisibility,
    attachDharaPhoto,
    retryDharaPhoto,
    removeDharaPhoto,
    isReadOnly,
    isTrader,
    t,
  } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const line = order.farmerLines[lineIndex];
  // Legacy single-photo orders (before multi-photo support) are folded
  // in as a 'legacy' entry so they keep showing up here unchanged.
  const dharaPhotos = line.dharaPhotos?.length
    ? line.dharaPhotos
    : line.dharaPhotoUri
      ? [{ id: 'legacy', uri: line.dharaPhotoUri, uploaded: line.dharaPhotoUploaded }]
      : [];
  const farmer = farmers.find((f) => f.id === line.farmerId);
  const isPieceRate = line.rateUnit === 'piece';
  const canSeeRate = isTrader || staffVisibility.loadingRate;
  const canSeePayment = isTrader || staffVisibility.farmerPaidAmount;
  const isLocked = order.status === 'settled' || isReadOnly;

  // Lame/weak-bird batches are now entered on their own dedicated screen
  // (AddLameReadingScreen — a trader can have more than one batch on the
  // very same farmer, sold at different rates) and read straight off
  // `line` here; lineTotals' own resolveWeakBatches already folds in an
  // older order's single weakPieces/weakWeightKg/weakRate, so no local
  // editable copy is needed on this screen any more.
  const weakBatchCount =
    Array.isArray(line.weakBatches) && line.weakBatches.length > 0
      ? line.weakBatches.length
      : Number(line.weakPieces || 0) > 0 || Number(line.weakWeightKg || 0) > 0
        ? 1
        : 0;

  // Mixed-bird-type loading (e.g. Sonali @200 and Broiler @150 bought
  // from the same farmer on the same trip) — group readings under a
  // second priced "sub-farmer" right here, instead of having to
  // pre-plan it in NewOrderScreen. Leaving rate blank keeps the new
  // group purely informational (billed at the line's own rate), same
  // as every sub-farmer before this existed — see lineTotals.
  const [addingParty, setAddingParty] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyRate, setNewPartyRate] = useState('');
  const [newPartyBirdType, setNewPartyBirdType] = useState(() => (line.birdType || order.birdType) || birdTypes[0]?.key);

  // Editing one of those groups afterwards (name/rate/bird type) — its
  // readings stay tagged to it by id, untouched. Deleting one is handled
  // by removeSubParty itself (moves its readings back to Main).
  const [editingPartyId, setEditingPartyId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editBirdType, setEditBirdType] = useState('');

  const confirmRemoveSubParty = (sf) => {
    Alert.alert(t('subParty_removeConfirmTitle'), t('subParty_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => removeSubParty(orderId, 'farmer', lineIndex, sf.id) },
    ]);
  };

  const totals = lineTotals(line, { additiveWeak: true });
  const subFarmers = line.subFarmers || [];
  // Row 0 is just the main farmer's own location (no name — see
  // NewOrderScreen), so it's not a real "extra" farmer on its own.
  const namedSubFarmers = subFarmers.filter((sf) => sf.name);

  // The main card's OWN export is scoped to just the untagged/pooled
  // readings — same as every sub-farmer card's export is scoped to just
  // its own group — so tapping Export on any one card only ever gives
  // that card's own slice. The combined (parent + every sub-farmer)
  // receipt lives on the "All Farmers" export above instead.
  const mainLine = {
    ...line,
    weighings: line.weighings.filter((w) => !w.subFarmerId),
    subFarmers: [],
  };
  const mainTotals = lineTotals(mainLine, { additiveWeak: true });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        extraScrollHeight={20}
      >
        <Text style={type.h1}>{farmer?.name}</Text>
        {line.location ? (
          <Text style={[type.small, { marginTop: -8, color: colors.text, fontWeight: '600' }]}>
            {`📍 ${line.location}`}
          </Text>
        ) : farmer && [farmer.area, farmer.district, farmer.state, farmer.pincode].some(Boolean) ? (
          <Text style={[type.small, { marginTop: -8 }]}>
            {[farmer.area, farmer.district, farmer.state, farmer.pincode].filter(Boolean).join(', ')}
          </Text>
        ) : null}
        {!isPieceRate && line.expectedWeightKg ? (
          <Text style={[type.small, { marginTop: -8, color: colors.text, fontWeight: '700', fontSize: 13 }]}>
            {`Expected ~${Number(line.expectedWeightKg).toFixed(3)} kg`}
          </Text>
        ) : null}

        {isLocked ? (
          <Card style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>{isReadOnly && order.status !== 'settled' ? t('note_subscriptionReadOnly') : t('note_orderLocked')}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('pdf_allFarmers')}</Text>
          <PdfExportRow
            generateFn={generateMultiPartyPdf}
            buildParams={() => {
              const sections = [];
              if (mainTotals.pieces > 0) {
                sections.push({
                  order,
                  party: { ...farmer, name: `${farmer?.name} — ${birdTypeLabel((line.birdType || order.birdType))}` },
                  line: mainLine,
                  totals: mainTotals,
                  side: 'farmer',
                  canSeeRate,
                  canSeeAmount: canSeePayment,
                });
              }
              namedSubFarmers.forEach((sf) => {
                const bucket = subFarmerTotals(line, { additiveWeak: true }).find((b) => b.subFarmerId === sf.id) || {
                  pieces: 0,
                  weightKg: 0,
                  rate: Number(sf.rate) > 0 ? Number(sf.rate) : Number(line.rate || 0),
                  weakPieces: Number(sf.weakPieces || 0),
                  weakWeightKg: Number(sf.weakWeightKg || 0),
                };
                if (bucket.pieces <= 0) return;
                const sfLine = {
                  ...line,
                  location: sf.location || line.location,
                  rate: bucket.rate,
                  weighings: line.weighings.filter((w) => w.subFarmerId === sf.id),
                  subFarmers: [],
                  weakPieces: bucket.weakPieces,
                  weakWeightKg: bucket.weakWeightKg,
                  weakRate: Number(sf.weakRate || 0),
                  paidAmount: 0,
                };
                sections.push({
                  order,
                  party: { ...farmer, name: `${farmer?.name} — ${birdTypeLabel(sf.birdType || (line.birdType || order.birdType))}` },
                  line: sfLine,
                  totals: lineTotals(sfLine, { additiveWeak: true }),
                  side: 'farmer',
                  canSeeRate,
                  canSeeAmount: canSeePayment,
                });
              });
              return { order, sections };
            }}
          />
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.xs }]}>
            {farmer?.name} · {birdTypeLabel((line.birdType || order.birdType))}{namedSubFarmers.length > 0 ? ` (${t('newOrder_mainFarmer')})` : ''}
          </Text>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>
            {t('field_dhaarLabel')}
          </Text>
          <TouchableOpacity
            style={styles.readingsLink}
            onPress={() => navigation.navigate('AddReading', { orderId, lineIndex, side: 'farmer' })}
          >
            <Text style={type.body}>
              {mainLine.weighings.length > 0
                ? `${mainLine.weighings.length} ${t('label_readingsCount')}`
                : t('label_noReadingsYet')}
            </Text>
            <Text style={styles.addLink}>{isLocked ? t('btn_view') : t('btn_addReading')}</Text>
          </TouchableOpacity>

          <View style={styles.totalsBox}>
            {/* Weight is optional on a piece-rate line and often never
                entered — only show the kg figures when there actually is
                a weight, so a piece-only trade doesn't show a meaningless
                "0.000 kg". */}
            <Row
              label={t('label_total')}
              value={
                !isPieceRate || mainTotals.weightKg > 0
                  ? `${mainTotals.pieces} pc \u00b7 ${Number(mainTotals.weightKg || 0).toFixed(3)} kg`
                  : `${mainTotals.pieces} pc`
              }
            />
            {!isPieceRate || mainTotals.weightKg > 0 ? (
              <Row label={t('field_avgWeight')} value={`${mainTotals.avgWeight.toFixed(3)} kg`} />
            ) : null}
            {canSeeRate ? <Row label={t('field_rate')} value={`\u20b9${Number(line.rate || 0).toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`} /> : null}
            {canSeePayment && mainTotals.weakAmount > 0 ? (
              <>
                <Row
                  label={t('field_freshBird')}
                  value={
                    !isPieceRate || mainTotals.normalWeightKg > 0
                      ? `${mainTotals.pieces - mainTotals.weakPieces} pc \u00b7 ${Number(mainTotals.normalWeightKg || 0).toFixed(3)} kg = \u20b9${mainTotals.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `${mainTotals.pieces - mainTotals.weakPieces} pc = \u20b9${mainTotals.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  }
                />
                <Row
                  label={t('field_weakPieces')}
                  value={
                    !isPieceRate || mainTotals.weakWeightKg > 0
                      ? `${mainTotals.weakPieces} pc \u00b7 ${Number(mainTotals.weakWeightKg || 0).toFixed(3)} kg = \u20b9${mainTotals.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `${mainTotals.weakPieces} pc = \u20b9${mainTotals.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  }
                />
              </>
            ) : null}
            {canSeePayment ? <Row label={t('field_totalAmount')} value={`\u20b9${mainTotals.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} /> : null}
          </View>

          {/* Lame birds can go to more than one buyer at more than one rate
              on the very same farmer — entered on their own dedicated
              screen (same pattern as "Add Reading"), not inline here. */}
          <TouchableOpacity
            style={styles.readingsLink}
            onPress={() => navigation.navigate('AddLameReading', { orderId, lineIndex, side: 'farmer' })}
          >
            <Text style={type.body}>
              {weakBatchCount > 0 ? `${weakBatchCount} ${t('section_weakPieces')}` : t('section_weakPieces')}
            </Text>
            <Text style={styles.addLink}>{isLocked ? t('btn_view') : t('btn_addWeakPieces')}</Text>
          </TouchableOpacity>

          {mainTotals.pieces > 0 ? (
            <PdfExportRow
              buildParams={() => ({
                order,
                party: { ...farmer, name: `${farmer?.name} — ${birdTypeLabel((line.birdType || order.birdType))}` },
                line: mainLine,
                totals: mainTotals,
                side: 'farmer',
                canSeeRate,
                canSeeAmount: canSeePayment,
              })}
            />
          ) : null}

          <View style={{ marginTop: spacing.md }}>
            <MultiPhotoField
              photos={dharaPhotos.filter((p) => !p.subFarmerId)}
              onPick={() => !isLocked && pickDharaPhoto((uri) => attachDharaPhoto(orderId, 'farmer', lineIndex, uri))}
              onRemove={(photoId) => removeDharaPhoto(orderId, 'farmer', lineIndex, photoId)}
              onRetry={(p) => retryDharaPhoto(orderId, 'farmer', lineIndex, p.id, p.uri)}
            />
          </View>
        </Card>

        {namedSubFarmers.map((sf) => {
          const bucket = subFarmerTotals(line, { additiveWeak: true }).find((b) => b.subFarmerId === sf.id) || {
            pieces: 0,
            weightKg: 0,
            avgWeight: 0,
            rate: Number(sf.rate) > 0 ? Number(sf.rate) : Number(line.rate || 0),
            weakPieces: Number(sf.weakPieces || 0),
            weakWeightKg: Number(sf.weakWeightKg || 0),
            normalAmount: 0,
            weakAmount: 0,
            amount: 0,
          };
          const readingCount = line.weighings.filter((w) => w.subFarmerId === sf.id).length;
          const isEditing = editingPartyId === sf.id;
          const sfPhotos = dharaPhotos.filter((p) => p.subFarmerId === sf.id);
          // A standalone receipt scoped to just THIS group — reuses the
          // same PDF builder as the main card by handing it a "virtual"
          // line of its own (only this group's readings, billed at its
          // own rate/lame-bird tier, no nested sub-parties) instead of
          // duplicating any PDF-building logic.
          const virtualLine = {
            ...line,
            location: sf.location || line.location,
            rate: bucket.rate,
            weighings: line.weighings.filter((w) => w.subFarmerId === sf.id),
            subFarmers: [],
            subCustomers: [],
            weakPieces: bucket.weakPieces,
            weakWeightKg: bucket.weakWeightKg,
            weakRate: Number(sf.weakRate || 0),
            paidAmount: 0,
          };
          const virtualTotals = lineTotals(virtualLine, { additiveWeak: true });
          return (
            <Card key={sf.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs }}>
                <Text style={type.h2}>
                  {sf.name}{` · ${birdTypeLabel(sf.birdType || (line.birdType || order.birdType))}`}
                </Text>
                {!isLocked && !isEditing ? (
                  <View style={{ flexDirection: 'row', gap: spacing.md }}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingPartyId(sf.id);
                        setEditName(sf.name);
                        setEditRate(sf.rate ? String(sf.rate) : '');
                        setEditBirdType(sf.birdType || (line.birdType || order.birdType) || birdTypes[0]?.key);
                      }}
                    >
                      <Text style={styles.addLink}>{t('btn_edit')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => confirmRemoveSubParty(sf)}>
                      <Text style={[styles.addLink, { color: colors.danger }]}>{t('btn_remove')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              {isEditing ? (
                <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
                  <LabeledInput label={t('field_name')} value={editName} onChangeText={setEditName} />
                  <LabeledInput
                    label={t('field_rate')}
                    value={editRate}
                    onChangeText={setEditRate}
                    keyboardType="numeric"
                    placeholder={t('reading_ratedPartyRateHint')}
                  />
                  <Text style={[type.label, { marginTop: spacing.xs }]}>{t('field_birdType')}</Text>
                  <ChoiceChips
                    options={birdTypes.map((bt) => bt.label)}
                    value={birdTypes.find((bt) => bt.key === editBirdType)?.label || editBirdType}
                    onChange={(label) => setEditBirdType(birdTypes.find((bt) => bt.label === label)?.key || label)}
                  />
                  <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                    <TouchableOpacity
                      style={styles.addPartyBtn}
                      onPress={() => {
                        if (!editName.trim()) return;
                        updateSubParty(orderId, 'farmer', lineIndex, sf.id, {
                          name: editName,
                          rate: editRate,
                          birdType: editBirdType,
                        });
                        setEditingPartyId(null);
                      }}
                    >
                      <Text style={styles.addPartyBtnText}>{t('btn_save')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
                      onPress={() => setEditingPartyId(null)}
                    >
                      <Text style={{ color: colors.textMuted }}>{t('btn_cancel')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.readingsLink}
                onPress={() => navigation.navigate('AddReading', { orderId, lineIndex, side: 'farmer', initialSubFarmerId: sf.id })}
              >
                <Text style={type.body}>
                  {readingCount > 0 ? `${readingCount} ${t('label_readingsCount')}` : t('label_noReadingsYet')}
                </Text>
                <Text style={styles.addLink}>{isLocked ? t('btn_view') : t('btn_addReading')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.readingsLink}
                onPress={() => navigation.navigate('AddLameReading', { orderId, lineIndex, side: 'farmer', initialSubFarmerId: sf.id })}
              >
                <Text style={type.body}>
                  {(bucket.weakBatches || []).length > 0 ? `${bucket.weakBatches.length} ${t('section_weakPieces')}` : t('section_weakPieces')}
                </Text>
                <Text style={styles.addLink}>{isLocked ? t('btn_view') : t('btn_addWeakPieces')}</Text>
              </TouchableOpacity>
              <View style={styles.totalsBox}>
                {/* Weight is optional on a piece-rate line — hide the kg
                    figures rather than show a meaningless "0.000 kg". */}
                <Row
                  label={t('label_total')}
                  value={
                    !isPieceRate || bucket.weightKg > 0
                      ? `${bucket.pieces} pc · ${Number(bucket.weightKg || 0).toFixed(3)} kg`
                      : `${bucket.pieces} pc`
                  }
                />
                {!isPieceRate || bucket.weightKg > 0 ? (
                  <Row label={t('field_avgWeight')} value={`${bucket.avgWeight.toFixed(3)} kg`} />
                ) : null}
                {canSeePayment && bucket.weakAmount > 0 ? (
                  <>
                    <Row
                      label={t('field_freshBird')}
                      value={
                        !isPieceRate || bucket.weightKg - bucket.weakWeightKg > 0
                          ? `${bucket.pieces - bucket.weakPieces} pc · ${Number(bucket.weightKg - bucket.weakWeightKg || 0).toFixed(3)} kg = ₹${bucket.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : `${bucket.pieces - bucket.weakPieces} pc = ₹${bucket.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      }
                    />
                    <Row
                      label={t('field_weakPieces')}
                      value={
                        !isPieceRate || bucket.weakWeightKg > 0
                          ? `${bucket.weakPieces} pc · ${Number(bucket.weakWeightKg || 0).toFixed(3)} kg = ₹${bucket.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : `${bucket.weakPieces} pc = ₹${bucket.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      }
                    />
                  </>
                ) : null}
                {canSeeRate ? <Row label={t('field_rate')} value={`₹${bucket.rate}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`} /> : null}
                {canSeePayment ? (
                  <Row label={t('field_totalAmount')} value={`₹${bucket.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
                ) : null}
              </View>

              {bucket.pieces > 0 ? (
                <PdfExportRow
                  buildParams={() => ({
                    order,
                    party: { ...farmer, name: `${farmer?.name} — ${birdTypeLabel(sf.birdType || (line.birdType || order.birdType))}` },
                    line: virtualLine,
                    totals: virtualTotals,
                    side: 'farmer',
                    canSeeRate,
                    canSeeAmount: canSeePayment,
                  })}
                />
              ) : null}

              <View style={{ marginTop: spacing.md }}>
                <MultiPhotoField
                  photos={sfPhotos}
                  onPick={() => !isLocked && pickDharaPhoto((uri) => attachDharaPhoto(orderId, 'farmer', lineIndex, uri, sf.id))}
                  onRemove={(photoId) => removeDharaPhoto(orderId, 'farmer', lineIndex, photoId)}
                  onRetry={(p) => retryDharaPhoto(orderId, 'farmer', lineIndex, p.id, p.uri)}
                />
              </View>
            </Card>
          );
        })}

        {!isLocked ? (
          !addingParty ? (
            <TouchableOpacity
              onPress={() => {
                setNewPartyRate(String(line.rate || ''));
                setNewPartyName(farmer?.name || '');
                setAddingParty(true);
              }}
            >
              <Text style={styles.addLink}>{t('reading_addRatedPartyFarmer')}</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ gap: spacing.xs }}>
              <Text style={type.label}>{t('field_birdType')}</Text>
              <ChoiceChips
                options={birdTypes.map((bt) => bt.label)}
                value={birdTypes.find((bt) => bt.key === newPartyBirdType)?.label || newPartyBirdType}
                onChange={(label) => setNewPartyBirdType(birdTypes.find((b) => b.label === label)?.key || label)}
              />
              <LabeledInput
                label={t('field_name')}
                value={newPartyName}
                onChangeText={setNewPartyName}
                placeholder={farmer?.name}
              />
              <LabeledInput
                label={t('field_rate')}
                value={newPartyRate}
                onChangeText={setNewPartyRate}
                keyboardType="numeric"
                placeholder={t('reading_ratedPartyRateHint')}
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                <TouchableOpacity
                  style={styles.addPartyBtn}
                  onPress={() => {
                    addSubParty(orderId, 'farmer', lineIndex, {
                      name: newPartyName.trim() || farmer?.name || t('newOrder_mainFarmer'),
                      rate: newPartyRate,
                      birdType: newPartyBirdType,
                    });
                    setNewPartyName('');
                    setNewPartyRate('');
                    setAddingParty(false);
                  }}
                >
                  <Text style={styles.addPartyBtnText}>{t('btn_add')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
                  onPress={() => setAddingParty(false)}
                >
                  <Text style={{ color: colors.textMuted }}>{t('btn_cancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )
        ) : null}

        {/* Payment is only ever added in ONE place — Party History's own
            ledger (farmerLedger/customerLedger), which tracks a running
            balance across every order for this farmer, not one order at a
            time. So this order's own "due" is no longer a real number once
            a payment can land here instead of on this line — showing one
            would just go stale the moment a payment is added from Party
            History. This is a link only, no due/paid claim. */}
        {canSeePayment ? (
          <TouchableOpacity
            style={styles.paymentSummaryRow}
            onPress={() => navigation.navigate('PartyHistory', { type: 'farmer', id: line.farmerId })}
          >
            <Text style={type.body}>{t('btn_addPayment')}</Text>
            <Text style={styles.addLink}>{`💰 ${t('nav_history')}`}</Text>
          </TouchableOpacity>
        ) : null}

        {!isLocked ? <PrimaryButton title={t('btn_saveLoading')} onPress={() => navigation.goBack()} /> : null}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={{ fontSize: 12, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  readingsLink: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  totalsBox: {
    backgroundColor: colors.accentBg,
    borderRadius: 8,
    padding: 10,
    marginTop: spacing.sm,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  addPartyBtn: { flex: 1, backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  addPartyBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  paymentSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.md,
  },
});
