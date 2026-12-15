import React, { useState } from 'react';
import { View, Text, ScrollView, Switch, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, ScreenHeader, LabeledInput, Pill } from '../components/UI';
import { colors, spacing, type } from '../theme';

function ToggleRow({ label, value, onValueChange }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.md }}>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

// Trader-only: fine-grained control over exactly which fields staff are
// allowed to see, grouped by where they show up in the flow (loading,
// unloading, overall). One shared config for every staff member — see
// AppContext's staffVisibility / updateStaffVisibility, backed by a
// single jsonb column so a new toggle here never needs a DB migration.
const SECTIONS = [
  {
    titleKey: 'settings_sectionLoading',
    keys: [
      ['loadingRate', 'settings_loadingRate'],
      ['farmerPaidAmount', 'settings_farmerPaidAmount'],
    ],
  },
  {
    titleKey: 'settings_sectionUnloading',
    keys: [
      ['unloadingRate', 'settings_unloadingRate'],
      ['customerPaidAmount', 'settings_customerPaidAmount'],
      ['customerDue', 'settings_customerDue'],
    ],
  },
  {
    titleKey: 'settings_sectionOverall',
    keys: [
      ['shortage', 'settings_shortage'],
      ['profitLoss', 'settings_profitLoss'],
    ],
  },
];

export default function SettingsScreen() {
  const {
    staffVisibility,
    updateStaffVisibility,
    birdTypes,
    updateBirdTypes,
    autoAdvanceMinutes,
    updateAutoAdvanceMinutes,
    appLockEnabled,
    setAppLockEnabled,
    appLockAvailable,
    t,
  } = useApp();
  const [newBirdType, setNewBirdType] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [autoAdvanceInput, setAutoAdvanceInput] = useState(String(autoAdvanceMinutes));

  const saveAutoAdvance = () => {
    const minutes = Number(autoAdvanceInput);
    if (!minutes || minutes < 1) {
      setAutoAdvanceInput(String(autoAdvanceMinutes));
      return;
    }
    updateAutoAdvanceMinutes(minutes).catch((e) => {
      Alert.alert('Save nahi ho paya', e.message || 'Dobara try karein');
      setAutoAdvanceInput(String(autoAdvanceMinutes));
    });
  };

  const toggle = (key, value) => {
    updateStaffVisibility({ [key]: value }).catch((e) => {
      Alert.alert('Save nahi ho paya', e.message || 'Dobara try karein');
    });
  };

  const addBirdType = () => {
    const name = newBirdType.trim();
    if (!name) return;
    if (birdTypes.some((bt) => bt.key.toLowerCase() === name.toLowerCase())) {
      setNewBirdType('');
      return;
    }
    updateBirdTypes([...birdTypes, { key: name, label: name }]).catch((e) => {
      Alert.alert('Save nahi ho paya', e.message || 'Dobara try karein');
    });
    setNewBirdType('');
  };

  const removeBirdType = (key) => {
    if (birdTypes.length <= 1) {
      Alert.alert('Kam se kam ek bird type rakhna zaroori hai');
      return;
    }
    updateBirdTypes(birdTypes.filter((bt) => bt.key !== key)).catch((e) => {
      Alert.alert('Save nahi ho paya', e.message || 'Dobara try karein');
    });
  };

  const startEditBirdType = (bt) => {
    setEditingKey(bt.key);
    setEditValue(bt.label);
  };

  const cancelEditBirdType = () => {
    setEditingKey(null);
    setEditValue('');
  };

  // Key (what orders store) never changes here — only the label shown
  // in the app is edited, so renaming never breaks past orders.
  const saveEditBirdType = () => {
    const label = editValue.trim();
    if (!label) return;
    updateBirdTypes(birdTypes.map((bt) => (bt.key === editingKey ? { ...bt, label } : bt))).catch((e) => {
      Alert.alert('Save nahi ho paya', e.message || 'Dobara try karein');
    });
    setEditingKey(null);
    setEditValue('');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('nav_settings')} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.md }}
      >
        <Text style={type.h2}>{t('settings_title')}</Text>
        <Text style={[type.small, { marginTop: -spacing.sm }]}>{t('settings_subtitle')}</Text>

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('settings_appLock')}</Text>
          <Text style={[type.small, { color: colors.textMuted, marginBottom: spacing.sm }]}>
            {t('settings_appLockHint')}
          </Text>
          {appLockAvailable ? (
            <ToggleRow label={t('settings_appLockToggle')} value={appLockEnabled} onValueChange={setAppLockEnabled} />
          ) : (
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>
              {t('settings_appLockUnavailable')}
            </Text>
          )}
        </Card>

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('settings_autoAdvance')}</Text>
          <Text style={[type.small, { color: colors.textMuted, marginBottom: spacing.sm }]}>
            {t('settings_autoAdvanceHint')}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label={t('settings_autoAdvanceMinutes')}
                value={autoAdvanceInput}
                onChangeText={setAutoAdvanceInput}
                keyboardType="numeric"
              />
            </View>
            <TouchableOpacity onPress={saveAutoAdvance} style={{ marginBottom: spacing.sm }}>
              <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '700' }}>{t('btn_save')}</Text>
            </TouchableOpacity>
          </View>
        </Card>

        {SECTIONS.map((section) => (
          <Card key={section.titleKey}>
            <Text style={[type.label, { marginBottom: spacing.xs }]}>{t(section.titleKey)}</Text>
            {section.keys.map(([key, labelKey], i) => (
              <React.Fragment key={key}>
                {i > 0 ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
                <ToggleRow
                  label={t(labelKey)}
                  value={!!staffVisibility[key]}
                  onValueChange={(v) => toggle(key, v)}
                />
              </React.Fragment>
            ))}
          </Card>
        ))}

        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('settings_birdTypes')}</Text>
          {birdTypes.map((bt, i) => (
            <React.Fragment key={bt.key}>
              {i > 0 ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
              {editingKey === bt.key ? (
                <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', paddingVertical: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <LabeledInput label={t('settings_addBirdType')} value={editValue} onChangeText={setEditValue} />
                  </View>
                  <TouchableOpacity onPress={saveEditBirdType} style={{ marginBottom: spacing.sm }}>
                    <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '700' }}>{t('btn_save')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={cancelEditBirdType} style={{ marginBottom: spacing.sm }}>
                    <Text style={{ color: colors.textMuted, fontSize: 14, fontWeight: '700' }}>{t('btn_cancel')}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: spacing.sm,
                  }}
                >
                  <Pill text={bt.label} tone="default" />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                    <TouchableOpacity onPress={() => startEditBirdType(bt)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>{t('btn_edit')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeBirdType(bt.key)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={{ color: colors.danger, fontSize: 14, fontWeight: '700' }}>{'✕'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </React.Fragment>
          ))}
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', marginTop: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <LabeledInput
                label={t('settings_addBirdType')}
                value={newBirdType}
                onChangeText={setNewBirdType}
                placeholder="Jaise: Desi"
              />
            </View>
            <TouchableOpacity onPress={addBirdType} style={{ marginBottom: spacing.sm }}>
              <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '700' }}>{t('btn_add')}</Text>
            </TouchableOpacity>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
