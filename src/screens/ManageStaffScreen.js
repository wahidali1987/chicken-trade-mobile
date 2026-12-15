import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput, ChoiceChips, Pill, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';

const ROLES = ['Driver', 'Manager', 'Labour'];

function randomPassword() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// Trader-only screen: staff never sign up on their own, the trader
// creates the account here, sets a password, and shares it with them
// (WhatsApp/verbal) — see AuthScreen's staff login.
export default function ManageStaffScreen() {
  const { staff, addStaff, updateStaff, toggleStaffActive, t } = useApp();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState('Driver');
  const [password, setPassword] = useState(randomPassword());
  const [editingId, setEditingId] = useState(null);

  const resetAddForm = () => {
    setName('');
    setMobile('');
    setRole('Driver');
    setPassword(randomPassword());
  };

  const submit = async () => {
    if (!name || !mobile || !password) {
      Alert.alert('Naam, mobile aur password zaroori hai');
      return;
    }
    try {
      await addStaff({ name, mobile, role, password });
      Alert.alert('Staff add ho gaya', `Password: ${password}\nIse staff ke sath share kar dein — ye dobara nahi dikhega.`);
      resetAddForm();
      setAddOpen(false);
    } catch (e) {
      Alert.alert('Staff add nahi ho paya', e.message || 'Dobara try karein');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('manage_staffTitle')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        {staff.map((s) => (
          <Card key={s.id}>
            <View style={styles.rowBetween}>
              <Text style={type.h2}>{s.name}</Text>
              <Pill
                text={s.active === false ? 'Inactive' : 'Active'}
                tone={s.active === false ? 'danger' : 'success'}
              />
            </View>
            <Text style={[type.small, { marginTop: 4 }]}>
              {s.role} · {s.mobile}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm }}>
              <TouchableOpacity onPress={() => setEditingId(editingId === s.id ? null : s.id)}>
                <Text style={styles.link}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => toggleStaffActive(s.id)}>
                <Text style={[styles.link, { color: colors.danger }]}>
                  {s.active === false ? 'Activate karein' : 'Deactivate karein'}
                </Text>
              </TouchableOpacity>
            </View>

            {editingId === s.id ? (
              <EditStaffForm staff={s} onSave={updateStaff} onClose={() => setEditingId(null)} />
            ) : null}
          </Card>
        ))}

        <Card>
          <TouchableOpacity onPress={() => setAddOpen(true)}>
            <Text style={styles.addLink}>{t('manage_addStaff')}</Text>
          </TouchableOpacity>
        </Card>
      </ScrollView>

      <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={styles.modalHeader}>
            <Text style={type.h1}>{t('manage_addStaff')}</Text>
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
            <LabeledInput label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="numeric" />
            <Text style={[type.label, { marginBottom: 6 }]}>Role</Text>
            <ChoiceChips options={ROLES} value={role} onChange={setRole} />
            <View style={{ marginTop: spacing.sm }}>
              <LabeledInput
                label="Password (staff ko share karein)"
                value={password}
                onChangeText={setPassword}
              />
            </View>
            <PrimaryButton title="Add karein" onPress={submit} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function EditStaffForm({ staff, onSave, onClose }) {
  const [name, setName] = useState(staff.name);
  const [mobile, setMobile] = useState(staff.mobile);
  const [role, setRole] = useState(staff.role);

  return (
    <View style={{ marginTop: spacing.sm }}>
      <LabeledInput label="Naam" value={name} onChangeText={setName} />
      <LabeledInput label="Mobile" value={mobile} onChangeText={setMobile} keyboardType="numeric" />
      <Text style={[type.label, { marginBottom: 6 }]}>Role</Text>
      <ChoiceChips options={ROLES} value={role} onChange={setRole} />
      <PrimaryButton
        title="Save karein"
        onPress={() => {
          onSave(staff.id, { name, mobile, role });
          onClose();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  doneLink: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
