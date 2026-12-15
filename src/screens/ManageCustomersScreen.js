import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';

export default function ManageCustomersScreen({ navigation }) {
  const { customers, addCustomer, customerLedger, t } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [pincode, setPincode] = useState('');
  const [rate, setRate] = useState('');

  const submit = async () => {
    if (!name || !rate) {
      Alert.alert('Naam aur rate zaroori hai');
      return;
    }
    try {
      await addCustomer({ name, mobile, address, district, state, pincode, defaultRate: Number(rate) });
      setName('');
      setMobile('');
      setAddress('');
      setState('');
      setDistrict('');
      setPincode('');
      setRate('');
      setShowAdd(false);
    } catch (e) {
      Alert.alert('Customer add nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('manage_customersTitle')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        {customers.map((c) => {
          const ledger = customerLedger(c.id);
          return (
            <TouchableOpacity
              key={c.id}
              onPress={() => navigation.navigate('PartyHistory', { type: 'customer', id: c.id })}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>{c.name}</Text>
                  <Text
                    style={{
                      fontWeight: '600',
                      color: ledger.totalDue > 0 ? colors.danger : colors.success,
                    }}
                  >
                    Due {'₹'}{ledger.totalDue.toLocaleString('en-IN')}
                  </Text>
                </View>
                <Text style={[type.small, { marginTop: 4 }]}>
                  {[c.address, c.district, c.state, c.pincode].filter(Boolean).join(', ') || 'Address set nahi'} · {'₹'}{c.defaultRate}/kg
                </Text>
              </Card>
            </TouchableOpacity>
          );
        })}

        <Card>
          {!showAdd ? (
            <TouchableOpacity onPress={() => setShowAdd(true)}>
              <Text style={styles.addLink}>{t('manage_addCustomer')}</Text>
            </TouchableOpacity>
          ) : (
            <>
              <LabeledInput label="Naam" value={name} onChangeText={setName} />
              <LabeledInput label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="numeric" />
              <LabeledInput label="City/Village" value={address} onChangeText={setAddress} placeholder="City/village" />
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
              <LabeledInput
                label="Pincode"
                value={pincode}
                onChangeText={setPincode}
                keyboardType="numeric"
              />
              <LabeledInput label="Default rate /kg" value={rate} onChangeText={setRate} keyboardType="numeric" />
              <PrimaryButton title="Add karein" onPress={submit} />
            </>
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
