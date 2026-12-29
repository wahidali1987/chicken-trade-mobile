import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ChoiceChips, DateField } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';

// Dropdown-style multi-select: the card shows a compact trigger; tapping
// it opens a searchable modal list with checkable rows, plus an optional
// "add new" inline form. Selected items are then listed below the trigger
// with their full detail (not just a name) so the trader can double-check
// who/what is on this order without re-opening the modal. `onAdd` is
// optional — staff has no inline "add new" here (only Manage Staff can).
export function PartyPicker({
  title,
  items,
  selectedIds,
  onToggle,
  onAdd,
  extraFieldLabel,
  extraFieldKey,
  detail,
  unitFor,
  onUnitChange,
  rateFor,
  onRateChange,
  expectedFor,
  onExpectedChange,
  birdTypes,
  birdTypeFor,
  onBirdTypeChange,
  subPartiesFor,
  onSubPartiesChange,
  subPartiesTitle,
  subPartyNameLabel,
  subPartyAddLabel,
  ledgerFor,
  t,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [extra, setExtra] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [pincode, setPincode] = useState('');

  const resetAddForm = () => {
    setName('');
    setMobile('');
    setExtra('');
    setState('');
    setDistrict('');
    setPincode('');
  };

  // No rate field here — rate changes trip to trip, so the only rate that
  // matters is the one set per order line right after selecting (below).
  // A fresh party just starts with defaultRate 0.
  const submitAdd = () => {
    if (!name) {
      Alert.alert(t('alert_nameRequired'));
      return;
    }
    const id = onAdd({ name, mobile, defaultRate: 0, district, state, pincode, [extraFieldKey]: extra });
    onToggle(id);
    resetAddForm();
    setAddOpen(false);
  };

  const selectedItems = items.filter((i) => selectedIds.includes(i.id));
  const filtered = items.filter((i) => i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <Card style={{ marginBottom: spacing.md }}>
      <Text style={[type.h2, { marginBottom: spacing.sm }]}>{title}</Text>

      <TouchableOpacity style={styles.dropdownTrigger} onPress={() => setOpen(true)}>
        <Text
          style={[type.body, { flex: 1, color: selectedItems.length ? colors.text : colors.textMuted }]}
          numberOfLines={1}
        >
          {selectedItems.length ? `${selectedItems.length} ${t('newOrder_selectedCount')}` : t('newOrder_selectPlaceholder')}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'▾'}</Text>
      </TouchableOpacity>

      {selectedItems.length > 0 ? (
        <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
          {selectedItems.map((item) => (
            <View key={item.id} style={styles.selectedRow}>
              <View style={styles.selectedRowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '600' }]}>{item.name}</Text>
                  <Text style={type.small}>{detail(item)}</Text>
                </View>
                <TouchableOpacity onPress={() => onToggle(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.removeLink}>{t('btn_remove')}</Text>
                </TouchableOpacity>
              </View>
              {unitFor ? (
                <View style={{ marginTop: spacing.xs }}>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <LabeledInput
                        label={t('field_rate')}
                        value={rateFor(item.id)}
                        onChangeText={(v) => onRateChange(item.id, v)}
                        keyboardType="numeric"
                      />
                    </View>
                    {/* Expected weight is a kg-only concept — a hint for
                        staff about how much LOAD (in kg) to expect — so it
                        makes no sense on a piece-rate party. */}
                    {unitFor(item.id) !== 'piece' ? (
                      <View style={{ flex: 1 }}>
                        <LabeledInput
                          label={t('field_expectedWeightKg')}
                          value={expectedFor(item.id)}
                          onChangeText={(v) => onExpectedChange(item.id, v)}
                          keyboardType="numeric"
                          placeholder={t('field_expectedHint')}
                        />
                      </View>
                    ) : null}
                  </View>
                  <ChoiceChips
                    options={['Kg', 'Piece']}
                    value={unitFor(item.id) === 'piece' ? 'Piece' : 'Kg'}
                    onChange={(v) => onUnitChange(item.id, v === 'Piece' ? 'piece' : 'kg')}
                  />
                  {birdTypeFor ? (
                    <View style={{ marginTop: spacing.xs }}>
                      <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('field_birdType')}</Text>
                      <ChoiceChips
                        options={birdTypes.map((bt) => bt.label)}
                        value={birdTypes.find((bt) => bt.key === birdTypeFor(item.id))?.label || birdTypeFor(item.id)}
                        onChange={(label) => onBirdTypeChange(item.id, birdTypes.find((bt) => bt.label === label)?.key || label)}
                      />
                    </View>
                  ) : null}
                  {subPartiesFor ? (
                    <View style={{ marginTop: spacing.xs }}>
                      {(subPartiesFor(item.id).length
                        ? subPartiesFor(item.id)
                        : [{ id: null, name: '', location: '' }]
                      ).map((sf, si) => {
                        const currentList = subPartiesFor(item.id);
                        const patchRow = (patch) => {
                          if (currentList.length === 0) {
                            onSubPartiesChange(item.id, [{ id: Date.now(), name: '', location: '', ...patch }]);
                          } else {
                            onSubPartiesChange(
                              item.id,
                              currentList.map((x) => (x.id === sf.id ? { ...x, ...patch } : x))
                            );
                          }
                        };
                        // Row 0 is the already-selected main party itself —
                        // only its location needs asking, its name is just
                        // `item.name`. Only rows added via "+ Add another"
                        // are genuinely different people, so only those get
                        // a name field.
                        if (si === 0) {
                          return (
                            <LabeledInput
                              key={sf.id ?? 'empty'}
                              label={t('newOrder_subFarmerLocation')}
                              value={sf.location}
                              onChangeText={(v) => patchRow({ location: v })}
                              placeholder={t('newOrder_locationPlaceholder')}
                            />
                          );
                        }
                        return (
                          <View key={sf.id} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
                            <View style={{ flex: 1 }}>
                              <LabeledInput
                                label={si === 1 ? subPartyNameLabel : undefined}
                                value={sf.name}
                                onChangeText={(v) => patchRow({ name: v })}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <LabeledInput
                                label={si === 1 ? t('newOrder_subFarmerLocation') : undefined}
                                value={sf.location}
                                onChangeText={(v) => patchRow({ location: v })}
                                placeholder={t('newOrder_locationPlaceholder')}
                              />
                            </View>
                            <TouchableOpacity
                              onPress={() =>
                                onSubPartiesChange(item.id, currentList.filter((x) => x.id !== sf.id))
                              }
                              style={{ marginBottom: spacing.sm }}
                            >
                              <Text style={{ color: colors.danger, fontSize: 18, fontWeight: '700' }}>{'✕'}</Text>
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                      <TouchableOpacity
                        onPress={() =>
                          onSubPartiesChange(item.id, [
                            ...(subPartiesFor(item.id).length
                              ? subPartiesFor(item.id)
                              : [{ id: Date.now(), name: '', location: '' }]),
                            { id: Date.now() + 1, name: '', location: '' },
                          ])
                        }
                      >
                        <Text style={styles.addLink}>{`+ ${subPartyAddLabel}`}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                  {ledgerFor ? (
                    <ForecastNote
                      ledger={ledgerFor(item.id)}
                      expectedWeightKg={expectedFor(item.id)}
                      rate={rateFor(item.id)}
                      t={t}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={styles.modalHeader}>
            <Text style={type.h1}>{title}</Text>
            <TouchableOpacity onPress={() => setOpen(false)}>
              <Text style={styles.doneLink}>{t('btn_done')}</Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: spacing.lg }}>
            <LabeledInput label={t('ui_search')} value={search} onChangeText={setSearch} placeholder={t('search_placeholder')} />
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 2 }}
            renderItem={({ item }) => {
              const active = selectedIds.includes(item.id);
              return (
                <TouchableOpacity
                  onPress={() => onToggle(item.id)}
                  style={[styles.pickRow, active && styles.pickRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={type.body}>{item.name}</Text>
                    <Text style={type.small}>{detail(item)}</Text>
                  </View>
                  {active ? <Text style={{ color: colors.success, fontSize: 16 }}>{'✓'}</Text> : null}
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: spacing.md }}>
                {t('note_noMatchFound')}
              </Text>
            }
            ListFooterComponent={
              onAdd ? (
                <TouchableOpacity style={{ marginTop: spacing.md }} onPress={() => setAddOpen(true)}>
                  <Text style={styles.addLink}>{`+ ${t('newOrder_addNew')}`}</Text>
                </TouchableOpacity>
              ) : null
            }
          />
        </SafeAreaView>
      </Modal>

      {onAdd ? (
        <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
            <View style={styles.modalHeader}>
              <Text style={type.h1}>{t('newOrder_addNew')}</Text>
              <TouchableOpacity
                onPress={() => {
                  resetAddForm();
                  setAddOpen(false);
                }}
              >
                <Text style={styles.doneLink}>{t('btn_cancel')}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
              keyboardShouldPersistTaps="handled"
            >
              <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
              <LabeledInput
                label={t('field_mobile')}
                value={mobile}
                onChangeText={setMobile}
                keyboardType="numeric"
              />
              <LabeledInput
                label={extraFieldLabel}
                value={extra}
                onChangeText={setExtra}
                placeholder="City/village"
              />
              <SelectDropdown
                label={t('field_state')}
                value={state}
                options={INDIAN_STATES}
                onChange={(v) => {
                  setState(v);
                  setDistrict('');
                }}
              />
              <SelectDropdown
                label={t('field_district')}
                value={district}
                options={DISTRICTS_BY_STATE[state] || []}
                onChange={setDistrict}
                placeholder={state ? t('newOrder_selectPlaceholder') : t('field_selectStateFirst')}
              />
              <LabeledInput label={t('field_pincode')} value={pincode} onChangeText={setPincode} keyboardType="numeric" />
              <PrimaryButton title={t('btn_add')} onPress={submitAdd} />
            </ScrollView>
          </SafeAreaView>
        </Modal>
      ) : null}
    </Card>
  );
}

// Shows a rough shortage forecast once the trader has entered an
// "expected weight" hint: uses this party's own historical average
// shortage % (from every past order they were part of) applied to the
// hinted weight — an estimate to plan for, not a real number (only
// actual weighings after loading/delivery are).
function ForecastNote({ ledger, expectedWeightKg, rate, t }) {
  if (!ledger || !ledger.rows.length) {
    return (
      <Text style={[type.small, { marginTop: spacing.xs, color: colors.textMuted }]}>
        {t('forecast_noHistory')}
      </Text>
    );
  }
  const pct = ledger.avgShortagePct;
  const weight = Number(expectedWeightKg || 0);
  if (!weight) {
    return (
      <Text style={[type.small, { marginTop: spacing.xs, color: colors.textMuted }]}>
        {`${t('forecast_basedOn')}: ${pct.toFixed(1)}%`}
      </Text>
    );
  }
  const shortageKg = weight * (pct / 100);
  const value = shortageKg * Number(rate || ledger.avgRate || 0);
  return (
    <Text style={[type.small, { marginTop: spacing.xs, color: colors.warning }]}>
      {`${t('forecast_basedOn')}: ${pct.toFixed(1)}% · ${t('forecast_estimate')}: ~${shortageKg.toFixed(3)} kg (₹${value.toFixed(2)})`}
    </Text>
  );
}

export function farmerDetail(f) {
  const place = [f.area, f.district, f.state, f.pincode].filter(Boolean).join(', ');
  const rate = Number(f.defaultRate || 0) > 0 ? `₹${Number(f.defaultRate).toFixed(2)}/kg` : null;
  return [f.mobile || null, place || null, rate].filter(Boolean).join(' · ');
}

export function customerDetail(c) {
  const place = [c.address, c.district, c.state, c.pincode].filter(Boolean).join(', ');
  const rate = Number(c.defaultRate || 0) > 0 ? `₹${Number(c.defaultRate).toFixed(2)}/kg` : null;
  return [c.mobile || null, place || null, rate].filter(Boolean).join(' · ');
}

function staffDetail(s) {
  return [s.role, s.mobile || null].filter(Boolean).join(' · ');
}

export default function NewOrderScreen({ route, navigation }) {
  const { farmers, customers, staff, orders, birdTypes, addFarmer, addCustomer, addOrder, updateOrder, farmerLedger, customerLedger, isReadOnly, t } = useApp();
  const editOrderId = route?.params?.editOrderId;
  const existingOrder = editOrderId ? orders.find((o) => o.id === editOrderId) : null;
  const isEditing = !!existingOrder;

  const [farmerIds, setFarmerIds] = useState(() => (existingOrder ? existingOrder.farmerLines.map((l) => l.farmerId) : []));
  const [customerIds, setCustomerIds] = useState(() => (existingOrder ? existingOrder.customerLines.map((l) => l.customerId) : []));
  const [staffIds, setStaffIds] = useState(() => (existingOrder ? existingOrder.staffIds || [] : []));
  // No order-level picker any more — each farmer/customer picks its own
  // bird type below (see birdTypeFor/onBirdTypeChange); this is just the
  // fallback for a party that hasn't been given one of its own yet.
  const birdType = existingOrder?.birdType || birdTypes[0]?.key;
  const [orderDate, setOrderDate] = useState(() => existingOrder?.date || new Date().toISOString().slice(0, 10));
  // Rate can be per-kg (default, most common) or per-piece, and is
  // pre-filled from the master's default rate but editable per order
  // (negotiated rate can differ trip to trip). Expected weight is just a
  // hint for staff about how much load to expect — it never feeds into
  // any calculation, only the actual weighings recorded later do.
  const [farmerUnits, setFarmerUnits] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.farmerLines.map((l) => [l.farmerId, l.rateUnit])) : {}
  );
  const [customerUnits, setCustomerUnits] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.customerLines.map((l) => [l.customerId, l.rateUnit])) : {}
  );
  const [farmerRates, setFarmerRates] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.farmerLines.map((l) => [l.farmerId, String(l.rate)])) : {}
  );
  const [customerRates, setCustomerRates] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.customerLines.map((l) => [l.customerId, String(l.rate)])) : {}
  );
  const [farmerExpected, setFarmerExpected] = useState(() =>
    existingOrder
      ? Object.fromEntries(existingOrder.farmerLines.map((l) => [l.farmerId, l.expectedWeightKg ? String(l.expectedWeightKg) : '']))
      : {}
  );
  const [customerExpected, setCustomerExpected] = useState(() =>
    existingOrder
      ? Object.fromEntries(existingOrder.customerLines.map((l) => [l.customerId, l.expectedWeightKg ? String(l.expectedWeightKg) : '']))
      : {}
  );
  // A line can override the order's own default bird type (set above) —
  // e.g. one farmer's load is Sonali while another's, on the same order,
  // is Broiler. Falls back to the order default when a party hasn't been
  // given its own.
  const [farmerBirdTypes, setFarmerBirdTypes] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.farmerLines.map((l) => [l.farmerId, l.birdType || existingOrder.birdType])) : {}
  );
  const [customerBirdTypes, setCustomerBirdTypes] = useState(() =>
    existingOrder ? Object.fromEntries(existingOrder.customerLines.map((l) => [l.customerId, l.birdType || existingOrder.birdType])) : {}
  );
  // Name+location is always entered here — one row covers the common
  // single-party-single-location case, and the trader can add more rows
  // when the same line is actually sourced from (farmer side) several of
  // the registered farmer's own sub-farmers, or delivered to (customer
  // side) several sub-customers/hawkers, across different villages/spots.
  // Old orders saved this as separate `location`/`companyFarmerName`
  // fields before this list existed — seed a single row from those so
  // editing an old order doesn't show it empty.
  // Row 0 is always the main party's own location (no name — see the
  // picker UI below). If a name ever ended up on that first row anyway
  // (older app versions, or a since-fixed migration bug that briefly
  // carried a legacy companyFarmerName into row 0), surface it as its own
  // proper row instead of silently hiding it, so the trader can see it
  // and fix/remove it rather than it invisibly showing up elsewhere
  // (e.g. as a stray sub-farmer chip on the Add Reading screen).
  const normalizeSubParties = (list) => {
    if (!list || list.length === 0) return [];
    const [first, ...rest] = list;
    if (!first.name) return list;
    return [{ id: Date.now(), name: '', location: first.location || '' }, { ...first }, ...rest];
  };
  const [farmerSubFarmers, setFarmerSubFarmers] = useState(() =>
    existingOrder
      ? Object.fromEntries(
          existingOrder.farmerLines.map((l) => [
            l.farmerId,
            l.subFarmers?.length
              ? normalizeSubParties(l.subFarmers)
              : l.location || l.companyFarmerName
                ? [
                    { id: Date.now(), name: '', location: l.location || '' },
                    ...(l.companyFarmerName
                      ? [{ id: Date.now() + 1, name: l.companyFarmerName, location: '' }]
                      : []),
                  ]
                : [],
          ])
        )
      : {}
  );
  const [customerSubParties, setCustomerSubParties] = useState(() =>
    existingOrder
      ? Object.fromEntries(
          existingOrder.customerLines.map((l) => [
            l.customerId,
            l.subCustomers?.length
              ? normalizeSubParties(l.subCustomers)
              : l.location
                ? [{ id: Date.now(), name: '', location: l.location }]
                : [],
          ])
        )
      : {}
  );

  const toggle = (setFn) => (id) =>
    setFn((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const setMapValue = (setFn) => (id, value) => setFn((prev) => ({ ...prev, [id]: value }));

  // A new party (no unit chosen for it yet) defaults to whichever unit
  // most of this side's OTHER parties already use, instead of always
  // hardcoding 'kg' — a trader adding a 3rd farmer to an order where the
  // first two are piece-priced almost certainly meant piece too, not kg.
  // Order totals (AppContext's orderTotals) can only cleanly measure
  // shortage/avg-rate in ONE unit per side, so reducing accidental
  // mixing here matters even though a trader can still explicitly pick
  // a different unit per party.
  const pickDominantUnit = (unitsObj) => {
    const vals = Object.values(unitsObj).filter(Boolean);
    if (vals.length === 0) return 'kg';
    return vals.filter((v) => v === 'piece').length > vals.length / 2 ? 'piece' : 'kg';
  };

  const activeStaff = staff.filter((s) => s.active !== false);
  const activeFarmers = farmers.filter((f) => !f.archived);
  const activeCustomers = customers.filter((c) => !c.archived);

  const submit = async () => {
    if (isReadOnly) return;
    if (farmerIds.length === 0 || customerIds.length === 0) {
      Alert.alert(t('alert_selectPartyRequired'));
      return;
    }
    // Editing an existing order: a party that's still selected keeps its
    // weighings/payment/photo data (only rate/unit/expected weight get
    // updated from the form); a newly-added party starts blank. A party
    // that got deselected is simply dropped from the line list below.
    const farmerLines = farmerIds.map((id) => {
      const f = farmers.find((x) => x.id === id);
      const existing = existingOrder?.farmerLines.find((l) => l.farmerId === id);
      const subFarmers = (farmerSubFarmers[id] || []).filter((sf) => sf.name.trim() || sf.location.trim());
      const farmerRateUnit = farmerUnits[id] || pickDominantUnit(farmerUnits);
      return {
        ...(existing || { weighings: [], paymentMode: 'cash', paidAmount: 0 }),
        farmerId: id,
        rate: farmerRates[id] !== undefined ? Number(farmerRates[id]) : f.defaultRate,
        rateUnit: farmerRateUnit,
        // Expected weight is a kg-only concept (a hint for staff about how
        // much LOAD to expect) — cleared for a piece-rate party rather than
        // keeping a stale value around from before it was switched to piece.
        expectedWeightKg: farmerRateUnit === 'piece' ? null : farmerExpected[id] ? Number(farmerExpected[id]) : null,
        birdType: farmerBirdTypes[id] || birdType,
        subFarmers,
        // Mirrored from the first row so older display code that still
        // reads line.location/companyFarmerName (TraderHomeScreen's order
        // card, etc.) keeps working without needing its own subFarmers-
        // aware fallback.
        location: subFarmers[0]?.location?.trim() || '',
        companyFarmerName: subFarmers[0]?.name?.trim() || '',
      };
    });
    const customerLines = customerIds.map((id) => {
      const c = customers.find((x) => x.id === id);
      const existing = existingOrder?.customerLines.find((l) => l.customerId === id);
      const subCustomers = (customerSubParties[id] || []).filter((sp) => sp.name.trim() || sp.location.trim());
      const customerRateUnit = customerUnits[id] || pickDominantUnit(customerUnits);
      return {
        ...(existing || { weighings: [], paymentMode: 'cash', paidAmount: 0 }),
        customerId: id,
        rate: customerRates[id] !== undefined ? Number(customerRates[id]) : c.defaultRate,
        rateUnit: customerRateUnit,
        // Expected weight is a kg-only concept — cleared for a piece-rate
        // party rather than keeping a stale value from before the switch.
        expectedWeightKg: customerRateUnit === 'piece' ? null : customerExpected[id] ? Number(customerExpected[id]) : null,
        birdType: customerBirdTypes[id] || birdType,
        subCustomers,
        // Mirrored from the first row for older display code that still
        // reads line.location.
        location: subCustomers[0]?.location?.trim() || '',
      };
    });
    try {
      if (isEditing) {
        updateOrder(existingOrder.id, () => ({
          farmerLines,
          customerLines,
          staffIds,
          birdType,
          date: orderDate,
        }));
        navigation.replace('OrderDetail', { orderId: existingOrder.id });
      } else {
        const id = await addOrder({
          farmerLines,
          customerLines,
          staffIds,
          birdType,
          date: orderDate,
          status: 'new',
        });
        navigation.replace('OrderDetail', { orderId: id });
      }
    } catch (e) {
      Alert.alert(
        isEditing ? t('alert_orderUpdateFailed') : t('alert_orderCreateFailed'),
        e.message || t('alert_tryAgain')
      );
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[type.h1, { marginBottom: spacing.md }]}>
          {isEditing ? t('editOrder_title') : t('newOrder_title')}
        </Text>

        <Card style={{ marginBottom: spacing.md }}>
          <DateField label={t('field_orderDate')} value={orderDate} onChange={setOrderDate} />
        </Card>

        <PartyPicker
          title={t('newOrder_loadingFarmers')}
          items={activeFarmers}
          selectedIds={farmerIds}
          onToggle={toggle(setFarmerIds)}
          onAdd={addFarmer}
          extraFieldLabel={t('field_area')}
          extraFieldKey="area"
          detail={farmerDetail}
          unitFor={(id) => farmerUnits[id] || pickDominantUnit(farmerUnits)}
          onUnitChange={setMapValue(setFarmerUnits)}
          rateFor={(id) => farmerRates[id] ?? ''}
          onRateChange={setMapValue(setFarmerRates)}
          expectedFor={(id) => farmerExpected[id] ?? ''}
          onExpectedChange={setMapValue(setFarmerExpected)}
          birdTypes={birdTypes}
          birdTypeFor={(id) => farmerBirdTypes[id] || birdType}
          onBirdTypeChange={setMapValue(setFarmerBirdTypes)}
          ledgerFor={farmerLedger}
          t={t}
        />

        <PartyPicker
          title={t('newOrder_unloadingCustomers')}
          items={activeCustomers}
          selectedIds={customerIds}
          onToggle={toggle(setCustomerIds)}
          onAdd={addCustomer}
          extraFieldLabel={t('field_address')}
          extraFieldKey="address"
          detail={customerDetail}
          unitFor={(id) => customerUnits[id] || pickDominantUnit(customerUnits)}
          onUnitChange={setMapValue(setCustomerUnits)}
          rateFor={(id) => customerRates[id] ?? ''}
          onRateChange={setMapValue(setCustomerRates)}
          expectedFor={(id) => customerExpected[id] ?? ''}
          onExpectedChange={setMapValue(setCustomerExpected)}
          birdTypes={birdTypes}
          birdTypeFor={(id) => customerBirdTypes[id] || birdType}
          onBirdTypeChange={setMapValue(setCustomerBirdTypes)}
          ledgerFor={customerLedger}
          t={t}
        />

        <PartyPicker
          title={t('newOrder_assignStaff')}
          items={activeStaff}
          selectedIds={staffIds}
          onToggle={toggle(setStaffIds)}
          detail={staffDetail}
          t={t}
        />

        <PrimaryButton title={isEditing ? t('editOrder_submit') : t('newOrder_submit')} onPress={submit} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.bg,
  },
  selectedRow: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.sm,
  },
  selectedRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  removeLink: { color: colors.danger, fontSize: 12, fontWeight: '600' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  doneLink: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pickRowActive: { backgroundColor: colors.accentBg, borderRadius: 8 },
  addLink: { color: colors.accent, fontSize: 13, marginTop: spacing.sm, fontWeight: '600' },
});
