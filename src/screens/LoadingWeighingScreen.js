import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Modal } from 'react-native';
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
  const canSeeRate = isTrader || staffVisibility.loadingRate;
  const canSeePayment = isTrader || staffVisibility.farmerPaidAmount;
  const isLocked = order.status === 'settled' || isReadOnly;

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState(line.paymentMode);
  const [paidAmount, setPaidAmount] = useState(String(line.paidAmount || ''));
  const [paymentNote, setPaymentNote] = useState(line.paymentNote || '');
  const [showWeak, setShowWeak] = useState(Number(line.weakPieces || 0) > 0);
  const [weakPieces, setWeakPieces] = useState(String(line.weakPieces || ''));
  const [weakWeightKg, setWeakWeightKg] = useState(String(line.weakWeightKg || ''));
  const [weakRate, setWeakRate] = useState(String(line.weakRate || ''));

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
  const [editWeakPieces, setEditWeakPieces] = useState('');
  const [editWeakWeightKg, setEditWeakWeightKg] = useState('');
  const [editWeakRate, setEditWeakRate] = useState('');

  const confirmRemoveSubParty = (sf) => {
    Alert.alert(t('subParty_removeConfirmTitle'), t('subParty_removeConfirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('btn_remove'), style: 'destructive', onPress: () => removeSubParty(orderId, 'farmer', lineIndex, sf.id) },
    ]);
  };

  const totals = lineTotals(
    {
      ...line,
      weakPieces: Number(weakPieces || 0),
      weakWeightKg: Number(weakWeightKg || 0),
      weakRate: Number(weakRate || 0),
    },
    { additiveWeak: true }
  );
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
    weakPieces: Number(weakPieces || 0),
    weakWeightKg: Number(weakWeightKg || 0),
    weakRate: Number(weakRate || 0),
  };
  const mainTotals = lineTotals(mainLine, { additiveWeak: true });

  const savePayment = () => {
    if (isLocked) {
      navigation.goBack();
      return;
    }
    updateOrder(orderId, (o) => {
      const lines = [...o.farmerLines];
      lines[lineIndex] = {
        ...lines[lineIndex],
        paymentMode,
        paidAmount: Number(paidAmount || 0),
        paymentNote: paymentNote.trim(),
        weakPieces: Number(weakPieces || 0),
        weakWeightKg: Number(weakWeightKg || 0),
        weakRate: Number(weakRate || 0),
      };
      return { farmerLines: lines };
    });
    navigation.goBack();
  };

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
        {line.expectedWeightKg ? (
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
            <Row label={t('label_total')} value={`${mainTotals.pieces} pc \u00b7 ${Number(mainTotals.weightKg || 0).toFixed(3)} kg`} />
            <Row label={t('field_avgWeight')} value={`${mainTotals.avgWeight.toFixed(3)} kg`} />
            {canSeeRate ? <Row label={t('field_rate')} value={`\u20b9${Number(line.rate || 0).toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}`} /> : null}
            {canSeePayment && mainTotals.weakAmount > 0 ? (
              <>
                <Row
                  label={t('field_freshBird')}
                  value={`${mainTotals.pieces - mainTotals.weakPieces} pc \u00b7 ${Number(mainTotals.normalWeightKg || 0).toFixed(3)} kg = \u20b9${mainTotals.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                />
                <Row
                  label={t('field_weakPieces')}
                  value={`${mainTotals.weakPieces} pc \u00b7 ${Number(mainTotals.weakWeightKg || 0).toFixed(3)} kg = \u20b9${mainTotals.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                />
              </>
            ) : null}
            {canSeePayment ? <Row label={t('field_totalAmount')} value={`\u20b9${mainTotals.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} /> : null}
          </View>

          {!isLocked ? (
            showWeak ? (
              <View style={{ marginTop: spacing.sm }}>
                <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('section_weakPieces')}</Text>
                <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('field_pieces')} value={weakPieces} onChangeText={setWeakPieces} keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('field_weakWeightKg')} value={weakWeightKg} onChangeText={setWeakWeightKg} keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('field_weakRate')} value={weakRate} onChangeText={setWeakRate} keyboardType="numeric" />
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setShowWeak(false);
                      setWeakPieces('');
                      setWeakWeightKg('');
                      setWeakRate('');
                    }}
                    style={{ marginBottom: spacing.sm }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={{ color: colors.danger, fontSize: 18, fontWeight: '700' }}>{'✕'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity onPress={() => setShowWeak(true)} style={{ marginTop: spacing.sm }}>
                <Text style={styles.addLink}>{t('btn_addWeakPieces')}</Text>
              </TouchableOpacity>
            )
          ) : null}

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
                        setEditWeakPieces(sf.weakPieces ? String(sf.weakPieces) : '');
                        setEditWeakWeightKg(sf.weakWeightKg ? String(sf.weakWeightKg) : '');
                        setEditWeakRate(sf.weakRate ? String(sf.weakRate) : '');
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
                  <Text style={[type.label, { marginTop: spacing.xs }]}>{t('section_weakPieces')}</Text>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <LabeledInput label={t('field_pieces')} value={editWeakPieces} onChangeText={setEditWeakPieces} keyboardType="numeric" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <LabeledInput label={t('field_weakWeightKg')} value={editWeakWeightKg} onChangeText={setEditWeakWeightKg} keyboardType="numeric" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <LabeledInput label={t('field_weakRate')} value={editWeakRate} onChangeText={setEditWeakRate} keyboardType="numeric" />
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                    <TouchableOpacity
                      style={styles.addPartyBtn}
                      onPress={() => {
                        if (!editName.trim()) return;
                        updateSubParty(orderId, 'farmer', lineIndex, sf.id, {
                          name: editName,
                          rate: editRate,
                          birdType: editBirdType,
                          weakPieces: editWeakPieces,
                          weakWeightKg: editWeakWeightKg,
                          weakRate: editWeakRate,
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
              <View style={styles.totalsBox}>
                <Row label={t('label_total')} value={`${bucket.pieces} pc · ${Number(bucket.weightKg || 0).toFixed(3)} kg`} />
                <Row label={t('field_avgWeight')} value={`${bucket.avgWeight.toFixed(3)} kg`} />
                {canSeePayment && bucket.weakAmount > 0 ? (
                  <>
                    <Row
                      label={t('field_freshBird')}
                      value={`${bucket.pieces - bucket.weakPieces} pc · ${Number(bucket.weightKg - bucket.weakWeightKg || 0).toFixed(3)} kg = ₹${bucket.normalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    />
                    <Row
                      label={t('field_weakPieces')}
                      value={`${bucket.weakPieces} pc · ${Number(bucket.weakWeightKg || 0).toFixed(3)} kg = ₹${bucket.weakAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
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

        {canSeePayment ? (
          <TouchableOpacity style={styles.paymentSummaryRow} onPress={() => setPaymentModalOpen(true)}>
            <View>
              <Text style={type.body}>
                {Number(paidAmount || 0) > 0
                  ? `${paymentMode} · ₹${Number(paidAmount || 0).toFixed(2)}`
                  : t('btn_addPayment')}
              </Text>
              {Number(paidAmount || 0) < totals.amount ? (
                <Text style={{ color: colors.danger, fontSize: 12, marginTop: 2 }}>
                  {`${t('field_totalDue')}: ₹${(totals.amount - Number(paidAmount || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </Text>
              ) : null}
            </View>
            <Text style={styles.addLink}>{isLocked ? t('btn_view') : t('btn_edit')}</Text>
          </TouchableOpacity>
        ) : null}

        <Modal visible={paymentModalOpen} animationType="slide" transparent onRequestClose={() => setPaymentModalOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={type.h2}>{t('section_farmerPayment')}</Text>
                <TouchableOpacity onPress={() => setPaymentModalOpen(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: colors.textMuted }}>{'✕'}</Text>
                </TouchableOpacity>
              </View>
              {!isLocked ? (
                <>
                  <Text style={[type.label, { marginBottom: 6 }]}>{t('field_paymentMode')}</Text>
                  <ChoiceChips
                    options={['Cash', 'Online', 'Cheque', t('btn_fullPaid')]}
                    value={paymentMode}
                    onChange={(v) => {
                      if (v === t('btn_fullPaid')) {
                        setPaidAmount(String(totals.amount));
                        if (!paymentMode) setPaymentMode('Cash');
                      } else {
                        setPaymentMode(v);
                      }
                    }}
                  />
                  <View style={{ marginTop: spacing.sm }}>
                    <LabeledInput
                      label={t('field_paidGiven')}
                      value={paidAmount}
                      onChangeText={setPaidAmount}
                      keyboardType="numeric"
                    />
                  </View>
                  <LabeledInput
                    label={t('field_paymentNote')}
                    value={paymentNote}
                    onChangeText={setPaymentNote}
                    placeholder={t('field_paymentNoteHint')}
                  />
                  {Number(paidAmount || 0) < totals.amount ? (
                    <Text style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>
                      {`${t('field_totalDue')}: ₹${(totals.amount - Number(paidAmount || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={type.body}>
                    {paymentMode} · ₹{Number(paidAmount || 0).toFixed(2)}
                  </Text>
                  {paymentNote ? (
                    <Text style={[type.small, { color: colors.textMuted, marginTop: 2 }]}>{paymentNote}</Text>
                  ) : null}
                </>
              )}
              <TouchableOpacity style={styles.modalDoneBtn} onPress={() => setPaymentModalOpen(false)}>
                <Text style={styles.addPartyBtnText}>{t('btn_done')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {!isLocked ? <PrimaryButton title={t('btn_saveLoading')} onPress={savePayment} /> : null}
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: spacing.lg,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  modalDoneBtn: {
    alignSelf: 'stretch',
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: spacing.md,
  },
});
