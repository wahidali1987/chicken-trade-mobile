import React, { useState } from 'react';
import { Text, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, SelectDropdown } from '../components/UI';
import { colors, spacing, type } from '../theme';

// Birds that died in transit — an order-level fact (it happens between
// loading and delivery, before the load is split across customers), not
// tied to any one customer's weighing. Lets the trader break the overall
// shortage into "explained by mortality" vs. everything else.
export default function MortalityScreen({ route, navigation }) {
  const { orderId } = route.params;
  const { orders, customers, updateOrder, isReadOnly, t } = useApp();
  const order = orders.find((o) => o.id === orderId);
  const isLocked = order.status === 'settled' || isReadOnly;

  const [mortalityCount, setMortalityCount] = useState(String(order.mortalityCount || ''));
  const [mortalityWeightKg, setMortalityWeightKg] = useState(String(order.mortalityWeightKg || ''));
  const [rejectedWeakCount, setRejectedWeakCount] = useState(String(order.rejectedWeakCount || ''));
  const [rejectedWeakWeightKg, setRejectedWeakWeightKg] = useState(String(order.rejectedWeakWeightKg || ''));
  const [rejectedWeakCustomerId, setRejectedWeakCustomerId] = useState(order.rejectedWeakCustomerId || '');
  const [rejectedWeakRate, setRejectedWeakRate] = useState(String(order.rejectedWeakRate || ''));

  const customerName = (id) => customers.find((c) => c.id === id)?.name;
  const activeCustomers = customers.filter((c) => !c.archived);

  const save = () => {
    if (isLocked) {
      navigation.goBack();
      return;
    }
    updateOrder(orderId, () => ({
      mortalityCount: Number(mortalityCount || 0),
      mortalityWeightKg: Number(mortalityWeightKg || 0),
      rejectedWeakCount: Number(rejectedWeakCount || 0),
      rejectedWeakWeightKg: Number(rejectedWeakWeightKg || 0),
      rejectedWeakCustomerId,
      rejectedWeakRate: Number(rejectedWeakRate || 0),
    }));
    navigation.goBack();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }}>
        <Text style={type.h1}>{t('section_mortalityAndWeak')}</Text>

        {isLocked ? (
          <Card style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>
              {isReadOnly && order.status !== 'settled' ? t('note_subscriptionReadOnly') : t('note_orderLocked')}
            </Text>
          </Card>
        ) : null}

        <Card>
          {!isLocked ? (
            <>
              <LabeledInput
                label={t('field_mortalityCount')}
                value={mortalityCount}
                onChangeText={setMortalityCount}
                keyboardType="numeric"
              />
              <LabeledInput
                label={t('field_mortalityWeightKg')}
                value={mortalityWeightKg}
                onChangeText={setMortalityWeightKg}
                keyboardType="numeric"
              />
            </>
          ) : (
            <Text style={type.body}>
              {Number(mortalityCount || 0) > 0
                ? `${mortalityCount} birds · ${Number(mortalityWeightKg || 0).toFixed(3)} kg`
                : t('note_noMortality')}
            </Text>
          )}
        </Card>

        <Card>
          <Text style={[type.h2, { marginBottom: spacing.sm }]}>{t('section_rejectedWeak')}</Text>
          {!isLocked ? (
            <>
              <LabeledInput
                label={t('field_rejectedWeakCount')}
                value={rejectedWeakCount}
                onChangeText={setRejectedWeakCount}
                keyboardType="numeric"
              />
              <LabeledInput
                label={t('field_rejectedWeakWeightKg')}
                value={rejectedWeakWeightKg}
                onChangeText={setRejectedWeakWeightKg}
                keyboardType="numeric"
              />
              <LabeledInput
                label={t('field_rejectedWeakRate')}
                value={rejectedWeakRate}
                onChangeText={setRejectedWeakRate}
                keyboardType="numeric"
              />
              <SelectDropdown
                label={t('field_rejectedWeakCustomer')}
                value={customerName(rejectedWeakCustomerId) || ''}
                options={activeCustomers.map((c) => c.name)}
                onChange={(name) => {
                  const match = customers.find((c) => c.name === name);
                  setRejectedWeakCustomerId(match?.id || '');
                }}
                placeholder="Select karein"
                onAddNew={() => navigation.navigate('AddCustomer')}
                addNewLabel={t('manage_addCustomer')}
              />
              {rejectedWeakCustomerId ? (
                <TouchableOpacity onPress={() => setRejectedWeakCustomerId('')} style={{ marginTop: -spacing.xs, marginBottom: spacing.sm }}>
                  <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>{t('btn_clearFilter')}</Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : (
            <Text style={type.body}>
              {Number(rejectedWeakCount || 0) > 0
                ? `${rejectedWeakCount} pc · ${Number(rejectedWeakWeightKg || 0).toFixed(3)} kg${
                    rejectedWeakRate ? ` · ₹${Number(rejectedWeakRate).toFixed(2)}/kg` : ''
                  }${rejectedWeakCustomerId ? ` · ${customerName(rejectedWeakCustomerId) || '?'}` : ''}`
                : t('note_noRejectedWeak')}
            </Text>
          )}
        </Card>

        {!isLocked ? <PrimaryButton title={t('btn_save')} onPress={save} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
