import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, FlatList, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DrawerActions, useNavigation } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { colors, spacing, radius, type } from '../theme';

export function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// Opens the side drawer menu regardless of how deep this screen is
// nested in its stack (DrawerActions bubbles up to the drawer).
export function ScreenHeader({ title, right }) {
  const navigation = useNavigation();
  return (
    <View style={styles.screenHeader}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <TouchableOpacity
          onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.menuIcon}>{'☰'}</Text>
        </TouchableOpacity>
        <Text style={type.h1}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function PrimaryButton({ title, onPress, disabled }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.primaryBtn, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.primaryBtnText}>{title}</Text>
    </TouchableOpacity>
  );
}

export function LabeledInput({ label, value, onChangeText, keyboardType, placeholder }) {
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType || 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
      />
    </View>
  );
}

// Compact "tap to pick from a searchable list" dropdown — used for things
// like the State field where a plain text input invites typos.
export function SelectDropdown({ label, value, options, onChange, placeholder }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = options.filter((o) => o.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={[styles.input, styles.selectTrigger]} onPress={() => setOpen(true)}>
        <Text style={{ flex: 1, fontSize: 14, color: value ? colors.text : colors.textMuted }} numberOfLines={1}>
          {value || placeholder || 'Select karein'}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'▾'}</Text>
      </TouchableOpacity>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={styles.selectHeader}>
            <Text style={type.h1}>{label}</Text>
            <TouchableOpacity onPress={() => setOpen(false)}>
              <Text style={styles.selectDone}>Band karein</Text>
            </TouchableOpacity>
          </View>
          <View style={{ paddingHorizontal: spacing.lg }}>
            <LabeledInput label="Search" value={search} onChangeText={setSearch} placeholder="Dhundo" />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(item) => item}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.selectRow, item === value && styles.selectRowActive]}
                onPress={() => {
                  onChange(item);
                  setSearch('');
                  setOpen(false);
                }}
              >
                <Text style={type.body}>{item}</Text>
                {item === value ? <Text style={{ color: colors.success }}>{'✓'}</Text> : null}
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: spacing.md }}>
                Koi match nahi mila.
              </Text>
            }
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function toIsoDate(d) {
  const tzOffsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 10);
}

// Native calendar date picker — `value`/onChange use 'YYYY-MM-DD' strings
// (matching how dates are stored everywhere else in this app).
export function DateField({ label, value, onChange, placeholder }) {
  const [show, setShow] = useState(false);
  const dateValue = value ? new Date(`${value}T00:00:00`) : new Date();

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={[styles.input, styles.selectTrigger]} onPress={() => setShow(true)}>
        <Text style={{ flex: 1, fontSize: 14, color: value ? colors.text : colors.textMuted }}>
          {value || placeholder || 'Date select karein'}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'📅'}</Text>
      </TouchableOpacity>

      {show ? (
        <DateTimePicker
          value={dateValue}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(event, selectedDate) => {
            setShow(false);
            if (event.type !== 'dismissed' && selectedDate) {
              onChange(toIsoDate(selectedDate));
            }
          }}
        />
      ) : null}
    </View>
  );
}

export function Pill({ text, tone }) {
  const toneStyles = {
    default: { bg: colors.border, fg: colors.textSecondary },
    warning: { bg: colors.warningBg, fg: colors.warning },
    success: { bg: colors.successBg, fg: colors.success },
    danger: { bg: colors.dangerBg, fg: colors.danger },
  }[tone || 'default'];
  return (
    <View style={[styles.pill, { backgroundColor: toneStyles.bg }]}>
      <Text style={{ fontSize: 11, color: toneStyles.fg, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function ChoiceChips({ options, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <TouchableOpacity
            key={opt}
            onPress={() => onChange(opt)}
            style={[
              styles.chip,
              { backgroundColor: active ? colors.text : colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 12, color: active ? colors.card : colors.textSecondary }}>
              {opt}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function StatBox({ label, value, valueColor, compact }) {
  return (
    <View style={[styles.statBox, compact && styles.statBoxCompact]}>
      <Text
        style={[styles.label, { textAlign: 'center', marginBottom: 2 }, compact && { fontSize: 10 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
      <Text
        style={[
          styles.statValue,
          { textAlign: 'center' },
          compact && { fontSize: 14 },
          valueColor && { color: valueColor },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  menuIcon: { fontSize: 20, color: colors.text },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  primaryBtn: {
    backgroundColor: colors.text,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  label: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  selectTrigger: { flexDirection: 'row', alignItems: 'center' },
  selectHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  selectDone: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  selectRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  selectRowActive: { backgroundColor: colors.accentBg, borderRadius: 8 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: 10,
  },
  statBoxCompact: { paddingHorizontal: 4, paddingVertical: 8 },
  statValue: { fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 2 },
});
