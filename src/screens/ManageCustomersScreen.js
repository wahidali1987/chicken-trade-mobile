import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ScreenHeader, ChoiceChips, MultiChoiceChips, StatBox, CallButton } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';

export default function ManageCustomersScreen({ navigation }) {
  const { customers, addCustomer, updateCustomer, archiveCustomer, customerLedger, birdTypes, isReadOnly, t } = useApp();
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  // null = show everyone; 'due'/'advance' = tapped a summary StatBox,
  // narrow the list below to just those customers.
  const [balanceFilter, setBalanceFilter] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [pincode, setPincode] = useState('');
  const [birdTypeKeys, setBirdTypeKeys] = useState([]);

  const toggleBirdType = (label) => {
    const key = birdTypes.find((bt) => bt.label === label)?.key || label;
    setBirdTypeKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const submit = async () => {
    if (isReadOnly) return;
    if (!name) {
      Alert.alert('Naam zaroori hai');
      return;
    }
    try {
      await addCustomer({ name, mobile, address, district, state, pincode, defaultRate: 0, birdTypes: birdTypeKeys });
      setName('');
      setMobile('');
      setAddress('');
      setState('');
      setDistrict('');
      setPincode('');
      setBirdTypeKeys([]);
      setShowAdd(false);
    } catch (e) {
      Alert.alert('Customer add nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  const confirmArchiveCustomer = (c) => {
    if (c.archived) {
      archiveCustomer(c.id, false);
      return;
    }
    Alert.alert(t('archive_confirmTitle'), t('archive_confirmBody'), [
      { text: t('btn_cancel'), style: 'cancel' },
      { text: t('archive_action'), onPress: () => archiveCustomer(c.id, true) },
    ]);
  };

  // Generic "any field" search — matches name, mobile, address, district,
  // state or pincode, whichever one the trader actually remembers.
  const matchesSearch = (c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.name, c.mobile, c.address, c.district, c.state, c.pincode]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  };
  const allVisible = customers
    .filter((c) => (showArchived ? c.archived : !c.archived))
    .filter(matchesSearch)
    .map((c) => ({ ...c, ledger: customerLedger(c.id) }));
  // Sum across the currently-shown (active/archived + search) list, so the
  // total always matches what's actually visible below it — computed
  // before the due/advance tap-filter so both boxes keep showing the
  // full totals even while one of them is tapped/active.
  const totalDueSum = allVisible.reduce((s, c) => s + c.ledger.totalDue, 0);
  const totalAdvanceSum = allVisible.reduce((s, c) => s + c.ledger.totalAdvance, 0);
  const visibleCustomers = allVisible.filter((c) => {
    if (balanceFilter === 'due') return c.ledger.totalDue > 0;
    if (balanceFilter === 'advance') return c.ledger.totalAdvance > 0;
    return true;
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('manage_customersTitle')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        <ChoiceChips
          options={[t('status_active'), t('status_archived')]}
          value={showArchived ? t('status_archived') : t('status_active')}
          onChange={(v) => setShowArchived(v === t('status_archived'))}
        />

        <LabeledInput
          label={t('ui_search')}
          value={search}
          onChangeText={setSearch}
          placeholder={t('search_anyFieldPlaceholder')}
        />

        {totalDueSum > 0 || totalAdvanceSum > 0 ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <TouchableOpacity
              style={{ flex: 1 }}
              onPress={() => setBalanceFilter(balanceFilter === 'due' ? null : 'due')}
            >
              <StatBox
                label={t('field_totalDue')}
                value={`₹${totalDueSum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                valueColor={totalDueSum > 0 ? colors.danger : colors.success}
                style={balanceFilter === 'due' ? styles.statBoxActive : null}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={{ flex: 1 }}
              onPress={() => setBalanceFilter(balanceFilter === 'advance' ? null : 'advance')}
            >
              <StatBox
                label={t('field_totalAdvance')}
                value={`₹${totalAdvanceSum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                valueColor={colors.success}
                style={balanceFilter === 'advance' ? styles.statBoxActive : null}
              />
            </TouchableOpacity>
          </View>
        ) : null}

        {balanceFilter ? (
          <TouchableOpacity onPress={() => setBalanceFilter(null)}>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>
              {`✕ ${balanceFilter === 'due' ? t('field_totalDue') : t('field_totalAdvance')} filter hatayein`}
            </Text>
          </TouchableOpacity>
        ) : null}

        {visibleCustomers.length === 0 && search.trim() ? (
          <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('note_noMatchFound')}</Text>
        ) : null}

        {visibleCustomers.map((c) => {
          const ledger = c.ledger;
          return (
            <Card key={c.id}>
              <TouchableOpacity onPress={() => navigation.navigate('PartyHistory', { type: 'customer', id: c.id })}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={type.h2}>{c.name}</Text>
                  {ledger.totalAdvance > 0 ? (
                    <Text style={{ color: colors.success, fontSize: 12, fontWeight: '700' }}>
                      {`${t('field_totalAdvance')}: ₹${ledger.totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  ) : ledger.totalDue > 0 ? (
                    <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>
                      {`${t('field_totalDue')}: ₹${ledger.totalDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  ) : null}
                </View>
                <Text style={[type.small, { marginTop: 4 }]}>
                  {[c.address, c.district, c.state, c.pincode].filter(Boolean).join(', ') || 'Address set nahi'}
                </Text>
                {(c.birdTypes || []).length > 0 ? (
                  <Text style={[type.small, { marginTop: 2, color: colors.accent }]}>
                    {(c.birdTypes || []).map((k) => birdTypes.find((bt) => bt.key === k)?.label || k).join(', ')}
                  </Text>
                ) : null}
              </TouchableOpacity>
              {c.mobile ? <CallButton phone={c.mobile} style={{ marginTop: spacing.xs }} /> : null}
              {!isReadOnly ? (
                <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm }}>
                  <TouchableOpacity onPress={() => setEditingId(editingId === c.id ? null : c.id)}>
                    <Text style={styles.link}>{t('btn_edit')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => confirmArchiveCustomer(c)}>
                    <Text style={[styles.link, { color: c.archived ? colors.accent : colors.danger }]}>
                      {c.archived ? t('unarchive_action') : t('archive_action')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {editingId === c.id && !isReadOnly ? (
                <EditCustomerForm customer={c} onSave={updateCustomer} onClose={() => setEditingId(null)} />
              ) : null}
            </Card>
          );
        })}

        {isReadOnly ? (
          <Card style={{ backgroundColor: colors.dangerBg, borderColor: colors.danger }}>
            <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
              {t('note_subscriptionReadOnly')}
            </Text>
          </Card>
        ) : (
        <Card>
          {!showAdd ? (
            <TouchableOpacity onPress={() => setShowAdd(true)}>
              <Text style={styles.addLink}>{t('manage_addCustomer')}</Text>
            </TouchableOpacity>
          ) : (
            <>
              <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
              <LabeledInput label={t('field_mobile')} value={mobile} onChangeText={setMobile} keyboardType="numeric" />
              <LabeledInput label={t('field_area')} value={address} onChangeText={setAddress} placeholder="City/village" />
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
                placeholder={state ? 'Select karein' : 'Pehle state select karein'}
              />
              <LabeledInput
                label={t('field_pincode')}
                value={pincode}
                onChangeText={setPincode}
                keyboardType="numeric"
              />
              <View style={{ marginBottom: spacing.sm }}>
                <Text style={[type.label, { marginBottom: 6 }]}>{t('field_birdTypesReared')}</Text>
                <MultiChoiceChips
                  options={birdTypes.map((bt) => bt.label)}
                  value={birdTypeKeys.map((k) => birdTypes.find((bt) => bt.key === k)?.label || k)}
                  onToggle={toggleBirdType}
                />
              </View>
              <PrimaryButton title={t('btn_add')} onPress={submit} />
            </>
          )}
        </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function EditCustomerForm({ customer, onSave, onClose }) {
  const { t, birdTypes } = useApp();
  const [name, setName] = useState(customer.name);
  const [mobile, setMobile] = useState(customer.mobile);
  const [address, setAddress] = useState(customer.address);
  const [state, setState] = useState(customer.state);
  const [district, setDistrict] = useState(customer.district);
  const [pincode, setPincode] = useState(customer.pincode);
  const [birdTypeKeys, setBirdTypeKeys] = useState(customer.birdTypes || []);

  const toggleBirdType = (label) => {
    const key = birdTypes.find((bt) => bt.label === label)?.key || label;
    setBirdTypeKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  return (
    <View style={{ marginTop: spacing.sm }}>
      <LabeledInput label={t('field_name')} value={name} onChangeText={setName} />
      <LabeledInput label={t('field_mobile')} value={mobile} onChangeText={setMobile} keyboardType="numeric" />
      <LabeledInput label={t('field_area')} value={address} onChangeText={setAddress} placeholder="City/village" />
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
        placeholder={state ? 'Select karein' : 'Pehle state select karein'}
      />
      <LabeledInput label={t('field_pincode')} value={pincode} onChangeText={setPincode} keyboardType="numeric" />
      <View style={{ marginBottom: spacing.sm }}>
        <Text style={[type.label, { marginBottom: 6 }]}>{t('field_birdTypesReared')}</Text>
        <MultiChoiceChips
          options={birdTypes.map((bt) => bt.label)}
          value={birdTypeKeys.map((k) => birdTypes.find((bt) => bt.key === k)?.label || k)}
          onToggle={toggleBirdType}
        />
      </View>
      <PrimaryButton
        title={t('btn_save')}
        onPress={() => {
          onSave(customer.id, { name, mobile, address, state, district, pincode, birdTypes: birdTypeKeys });
          onClose();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  statBoxActive: { borderWidth: 2, borderColor: colors.accent },
});
