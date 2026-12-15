import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';
import { INDIAN_STATES, DISTRICTS_BY_STATE } from '../data/constants';

export default function ManageFarmersScreen({ navigation }) {
  const { farmers, addFarmer, farmerLedger, t } = useApp();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [area, setArea] = useState('');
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
      await addFarmer({ name, mobile, area, district, state, pincode, defaultRate: Number(rate) });
      setName('');
      setMobile('');
      setArea('');
      setState('');
      setDistrict('');
      setPincode('');
      setRate('');
      setShowAdd(false);
    } catch (e) {
      Alert.alert('Farmer add nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('manage_farmersTitle')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        {farmers.map((f) => {
          const ledger = farmerLedger(f.id);
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => navigation.navigate('PartyHistory', { type: 'farmer', id: f.id })}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={type.h2}>{f.name}</Text>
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
                  {[f.area, f.district, f.state, f.pincode].filter(Boolean).join(', ') || 'Address set nahi'} · {'₹'}{f.defaultRate}/kg
                </Text>
              </Card>
            </TouchableOpacity>
          );
        })}

        <Card>
          {!showAdd ? (
            <TouchableOpacity onPress={() => setShowAdd(true)}>
              <Text style={styles.addLink}>{t('manage_addFarmer')}</Text>
            </TouchableOpacity>
          ) : (
            <>
              <LabeledInput label="Naam" value={name} onChangeText={setName} />
              <LabeledInput label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="numeric" />
              <LabeledInput label="City/Village" value={area} onChangeText={setArea} placeholder="City/village" />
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
