import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ChoiceChips, StatBox } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';
import { shortOrderId } from '../utils/format';

const SORT_OPTIONS = ['Date', 'Cost', 'Shortage', 'Due'];

// Shared "last 10 orders + sort" history screen for both a farmer and a
// customer (Section 9 of the spec) — same UI pattern either side, just
// pointed at a different ledger and master record.
export default function PartyHistoryScreen({ route, navigation }) {
  const { type, id } = route.params; // type: 'farmer' | 'customer'
  const {
    farmers,
    customers,
    staff,
    farmerLedger,
    customerLedger,
    updateFarmer,
    updateCustomer,
    t,
  } = useApp();

  const isFarmer = type === 'farmer';
  const party = (isFarmer ? farmers : customers).find((p) => p.id === id);
  const ledger = isFarmer ? farmerLedger(id) : customerLedger(id);

  const [sortBy, setSortBy] = useState('Date');
  const [sortDesc, setSortDesc] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(party?.name || '');
  const [mobile, setMobile] = useState(party?.mobile || '');
  const [extra, setExtra] = useState((isFarmer ? party?.area : party?.address) || '');
  const [state, setState] = useState(party?.state || '');
  const [district, setDistrict] = useState(party?.district || '');
  const [pincode, setPincode] = useState(party?.pincode || '');
  const [rate, setRate] = useState(String(party?.defaultRate ?? ''));

  const staffNames = (ids) =>
    (ids || []).map((sid) => staff.find((s) => s.id === sid)?.name).filter(Boolean).join(', ');

  const sortedRows = useMemo(() => {
    const rows = [...ledger.rows].sort((a, b) => (a.date < b.date ? 1 : -1));
    const last10 = showAll ? rows : rows.slice(0, 10);
    const key = { Date: 'date', Cost: 'amount', Shortage: 'shortagePct', Due: 'due' }[sortBy];
    const sorted = [...last10].sort((a, b) => {
      if (a[key] < b[key]) return sortDesc ? 1 : -1;
      if (a[key] > b[key]) return sortDesc ? -1 : 1;
      return 0;
    });
    return sorted;
  }, [ledger.rows, sortBy, sortDesc, showAll]);

  if (!party) return null;

  const saveDetails = () => {
    const patch = isFarmer
      ? { name, mobile, area: extra, district, state, pincode, defaultRate: Number(rate) || 0 }
      : { name, mobile, address: extra, district, state, pincode, defaultRate: Number(rate) || 0 };
    if (isFarmer) updateFarmer(id, patch);
    else updateCustomer(id, patch);
    setEditing(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Text style={type.h1}>{party.name}</Text>

        <Card>
          {!editing ? (
            <>
              <Row label="Mobile" value={party.mobile || '—'} />
              <Row label={isFarmer ? 'City/Village' : 'Address'} value={(isFarmer ? party.area : party.address) || '—'} />
              <Row label="District" value={party.district || '—'} />
              <Row label="State" value={party.state || '—'} />
              <Row label="Pincode" value={party.pincode || '—'} />
              <Row label="Default rate" value={`₹${party.defaultRate}/kg`} />
              <TouchableOpacity onPress={() => setEditing(true)} style={{ marginTop: spacing.sm }}>
                <Text style={styles.editLink}>{t('partyHistory_edit')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <LabeledInput label="Naam" value={name} onChangeText={setName} />
              <LabeledInput label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="numeric" />
              <LabeledInput
                label={isFarmer ? 'City/Village' : 'Address'}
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
              <LabeledInput label="Default rate /kg" value={rate} onChangeText={setRate} keyboardType="numeric" />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton title="Save karein" onPress={saveDetails} />
                </View>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setEditing(false)}
                >
                  <Text style={{ color: colors.textSecondary }}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox
            label="Total due"
            value={`₹${ledger.totalDue.toLocaleString('en-IN')}`}
            valueColor={ledger.totalDue > 0 ? colors.danger : colors.success}
          />
          <StatBox label="Avg rate" value={`₹${ledger.avgRate.toFixed(1)}/kg`} />
          <StatBox label="Avg shortage" value={`${ledger.avgShortagePct.toFixed(1)}%`} />
        </View>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>
            {showAll ? 'Poori history' : 'Pichle 10 orders'}
          </Text>
          <ChoiceChips options={SORT_OPTIONS} value={sortBy} onChange={setSortBy} />
          <TouchableOpacity
            onPress={() => setSortDesc((d) => !d)}
            style={{ alignSelf: 'flex-start', marginTop: spacing.xs }}
          >
            <Text style={styles.sortDirection}>
              {sortDesc ? 'Zyada se kam ↓' : 'Kam se zyada ↑'}
            </Text>
          </TouchableOpacity>

          <View style={{ marginTop: spacing.sm }}>
            {sortedRows.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>Koi order nahi mila.</Text>
            ) : (
              sortedRows.map((r) => (
                <TouchableOpacity
                  key={r.orderId}
                  style={styles.rowCard}
                  onPress={() => navigation.navigate('OrderDetail', { orderId: r.orderId })}
                >
                  <View style={styles.rowBetween}>
                    <Text style={type.body}>Order #{shortOrderId(r.orderId)} · {r.date}</Text>
                    <Text style={{ fontWeight: '600', color: r.due > 0 ? colors.danger : colors.success }}>
                      Due {'₹'}{r.due.toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <Text style={type.small}>
                    {r.pieces} pc · {r.weightKg} kg · {'₹'}{r.rate}/kg · shortage{' '}
                    {r.shortagePct.toFixed(1)}% · kharcha {'₹'}{r.expenseTotal}
                  </Text>
                  {r.staffIds?.length ? (
                    <Text style={type.small}>Staff: {staffNames(r.staffIds)}</Text>
                  ) : null}
                </TouchableOpacity>
              ))
            )}
          </View>

          {!showAll && ledger.rows.length > 10 ? (
            <TouchableOpacity onPress={() => setShowAll(true)} style={{ marginTop: spacing.sm }}>
              <Text style={styles.editLink}>Poori history dekhein ({ledger.rows.length})</Text>
            </TouchableOpacity>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={{ fontSize: 13, color: colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>{value}</Text>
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
  editLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  cancelBtn: { justifyContent: 'center', paddingHorizontal: spacing.md },
  sortDirection: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  rowCard: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
