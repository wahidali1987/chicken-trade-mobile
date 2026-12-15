import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ChoiceChips } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';

// Dropdown-style multi-select: the card shows a compact trigger; tapping
// it opens a searchable modal list with checkable rows, plus an optional
// "add new" inline form. Selected items are then listed below the trigger
// with their full detail (not just a name) so the trader can double-check
// who/what is on this order without re-opening the modal. `onAdd` is
// optional — staff has no inline "add new" here (only Manage Staff can).
function PartyPicker({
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
      Alert.alert('Naam zaroori hai');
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
          {selectedItems.length ? `${selectedItems.length} select kiya` : 'Select karein'}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'▾'}</Text>
      </TouchableOpacity>

      {selectedItems.length > 0 ? (
        <View style={{ marginTop: spacing.sm }}>
          {selectedItems.map((item) => (
            <View key={item.id} style={styles.selectedRow}>
              <View style={styles.selectedRowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '600' }]}>{item.name}</Text>
                  <Text style={type.small}>{detail(item)}</Text>
                </View>
                <TouchableOpacity onPress={() => onToggle(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.removeLink}>Hatayein</Text>
                </TouchableOpacity>
              </View>
              {unitFor ? (
                <View style={{ marginTop: spacing.xs }}>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <LabeledInput
                        label="Rate"
                        value={rateFor(item.id)}
                        onChangeText={(v) => onRateChange(item.id, v)}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <LabeledInput
                        label="Expected wajan (kg)"
                        value={expectedFor(item.id)}
                        onChangeText={(v) => onExpectedChange(item.id, v)}
                        keyboardType="numeric"
                        placeholder="Hint ke liye"
                      />
                    </View>
                  </View>
                  <ChoiceChips
                    options={['Kg', 'Piece']}
                    value={unitFor(item.id) === 'piece' ? 'Piece' : 'Kg'}
                    onChange={(v) => onUnitChange(item.id, v === 'Piece' ? 'piece' : 'kg')}
                  />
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
              <Text style={styles.doneLink}>Done</Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: spacing.lg }}>
            <LabeledInput label="Search" value={search} onChangeText={setSearch} placeholder="Naam se dhundo" />
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}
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
                Koi match nahi mila.
              </Text>
            }
            ListFooterComponent={
              onAdd ? (
                <TouchableOpacity style={{ marginTop: spacing.md }} onPress={() => setAddOpen(true)}>
                  <Text style={styles.addLink}>+ Naya add karein</Text>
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
              <Text style={type.h1}>Naya add karein</Text>
              <TouchableOpacity
                onPress={() => {
                  resetAddForm();
                  setAddOpen(false);
                }}
              >
                <Text style={styles.doneLink}>Cancel</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl }}
              keyboardShouldPersistTaps="handled"
            >
              <LabeledInput label="Naam" value={name} onChangeText={setName} />
              <LabeledInput
                label="Mobile"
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
                label="State"
                value={state}
                options={INDIAN_STATES}
                onChange={(v) => {
                  setState(v);
                  setDistrict('');
                }}
              />
              <SelectDropdown
                label="District"
                value={district}
                options={DISTRICTS_BY_STATE[state] || []}
                onChange={setDistrict}
                placeholder={state ? 'Select karein' : 'Pehle state select karein'}
              />
              <LabeledInput label="Pincode" value={pincode} onChangeText={setPincode} keyboardType="numeric" />
              <PrimaryButton title="Add karein" onPress={submitAdd} />
            </ScrollView>
          </SafeAreaView>
        </Modal>
      ) : null}
    </Card>
  );
}

function farmerDetail(f) {
  const place = [f.area, f.district, f.state, f.pincode].filter(Boolean).join(', ');
  return [f.mobile || null, place || null, `₹${f.defaultRate}/kg`].filter(Boolean).join(' · ');
}

function customerDetail(c) {
  const place = [c.address, c.district, c.state, c.pincode].filter(Boolean).join(', ');
  return [c.mobile || null, place || null, `₹${c.defaultRate}/kg`].filter(Boolean).join(' · ');
}

function staffDetail(s) {
  return [s.role, s.mobile || null].filter(Boolean).join(' · ');
}

export default function NewOrderScreen({ navigation }) {
  const { farmers, customers, staff, addFarmer, addCustomer, addOrder, t } = useApp();
  const [farmerIds, setFarmerIds] = useState([]);
  const [customerIds, setCustomerIds] = useState([]);
  const [staffIds, setStaffIds] = useState([]);
  // Rate can be per-kg (default, most common) or per-piece, and is
  // pre-filled from the master's default rate but editable per order
  // (negotiated rate can differ trip to trip). Expected weight is just a
  // hint for staff about how much load to expect — it never feeds into
  // any calculation, only the actual weighings recorded later do.
  const [farmerUnits, setFarmerUnits] = useState({});
  const [customerUnits, setCustomerUnits] = useState({});
  const [farmerRates, setFarmerRates] = useState({});
  const [customerRates, setCustomerRates] = useState({});
  const [farmerExpected, setFarmerExpected] = useState({});
  const [customerExpected, setCustomerExpected] = useState({});

  const toggle = (setFn) => (id) =>
    setFn((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const setMapValue = (setFn) => (id, value) => setFn((prev) => ({ ...prev, [id]: value }));

  const activeStaff = staff.filter((s) => s.active !== false);

  const submit = async () => {
    if (farmerIds.length === 0 || customerIds.length === 0) {
      Alert.alert('Kam se kam ek farmer aur ek customer chunein');
      return;
    }
    const farmerLines = farmerIds.map((id) => {
      const f = farmers.find((x) => x.id === id);
      return {
        farmerId: id,
        rate: farmerRates[id] !== undefined ? Number(farmerRates[id]) : f.defaultRate,
        rateUnit: farmerUnits[id] || 'kg',
        expectedWeightKg: farmerExpected[id] ? Number(farmerExpected[id]) : null,
        weighings: [],
        paymentMode: 'cash',
        paidAmount: 0,
      };
    });
    const customerLines = customerIds.map((id) => {
      const c = customers.find((x) => x.id === id);
      return {
        customerId: id,
        rate: customerRates[id] !== undefined ? Number(customerRates[id]) : c.defaultRate,
        rateUnit: customerUnits[id] || 'kg',
        expectedWeightKg: customerExpected[id] ? Number(customerExpected[id]) : null,
        weighings: [],
        paymentMode: 'cash',
        paidAmount: 0,
      };
    });
    try {
      const id = await addOrder({ farmerLines, customerLines, staffIds, status: 'new' });
      navigation.replace('OrderDetail', { orderId: id });
    } catch (e) {
      Alert.alert('Order create nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[type.h1, { marginBottom: spacing.md }]}>{t('newOrder_title')}</Text>

        <PartyPicker
          title={t('newOrder_loadingFarmers')}
          items={farmers}
          selectedIds={farmerIds}
          onToggle={toggle(setFarmerIds)}
          onAdd={addFarmer}
          extraFieldLabel="Area/village"
          extraFieldKey="area"
          detail={farmerDetail}
          unitFor={(id) => farmerUnits[id] || 'kg'}
          onUnitChange={setMapValue(setFarmerUnits)}
          rateFor={(id) => farmerRates[id] ?? String(farmers.find((f) => f.id === id)?.defaultRate ?? '')}
          onRateChange={setMapValue(setFarmerRates)}
          expectedFor={(id) => farmerExpected[id] ?? ''}
          onExpectedChange={setMapValue(setFarmerExpected)}
        />

        <PartyPicker
          title={t('newOrder_unloadingCustomers')}
          items={customers}
          selectedIds={customerIds}
          onToggle={toggle(setCustomerIds)}
          onAdd={addCustomer}
          extraFieldLabel="Address"
          extraFieldKey="address"
          detail={customerDetail}
          unitFor={(id) => customerUnits[id] || 'kg'}
          onUnitChange={setMapValue(setCustomerUnits)}
          rateFor={(id) => customerRates[id] ?? String(customers.find((c) => c.id === id)?.defaultRate ?? '')}
          onRateChange={setMapValue(setCustomerRates)}
          expectedFor={(id) => customerExpected[id] ?? ''}
          onExpectedChange={setMapValue(setCustomerExpected)}
        />

        <PartyPicker
          title={t('newOrder_assignStaff')}
          items={activeStaff}
          selectedIds={staffIds}
          onToggle={toggle(setStaffIds)}
          detail={staffDetail}
        />

        <PrimaryButton title={t('newOrder_submit')} onPress={submit} />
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
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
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
