import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import { useApp } from '../context/AppContext';
import { colors, spacing, type } from '../theme';
import { LANGUAGES, LANGUAGE_LABELS } from '../i18n/translations';

export default function CustomDrawerContent(props) {
  const { traderAccount, staff, session, logout, language, setLanguage, t, isOnline, pendingCount } = useApp();
  const insets = useSafeAreaInsets();
  const currentStaff = staff.find((s) => s.id === session?.staffId);
  const displayName = session?.role === 'trader' ? traderAccount?.name : currentStaff?.name;
  const displayRole = session?.role === 'trader' ? 'Trader' : currentStaff?.role;

  return (
    <View style={{ flex: 1 }}>
      <DrawerContentScrollView {...props}>
        <View style={styles.header}>
          <Text style={type.h1}>{t('appName')}</Text>
          {displayName ? (
            <Text style={[type.small, { marginTop: 4 }]}>
              {displayName}
              {displayRole ? ` · ${displayRole}` : ''}
            </Text>
          ) : null}
        </View>

        {!isOnline || pendingCount > 0 ? (
          <View style={styles.statusBanner}>
            <Text style={styles.statusText}>
              {!isOnline
                ? `Offline${pendingCount > 0 ? ` · ${pendingCount} changes pending` : ''}`
                : `Syncing ${pendingCount} pending changes...`}
            </Text>
          </View>
        ) : null}

        <View style={styles.languageSection}>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>{t('language')}</Text>
          <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
            {LANGUAGES.map((lang) => {
              const active = lang === language;
              return (
                <TouchableOpacity
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  style={[
                    styles.langChip,
                    { backgroundColor: active ? colors.text : colors.card },
                  ]}
                >
                  <Text style={{ fontSize: 12, color: active ? colors.card : colors.textSecondary }}>
                    {LANGUAGE_LABELS[lang]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <DrawerItemList {...props} />
      </DrawerContentScrollView>
      {/* Extra bottom padding for the phone's own nav bar/gesture area —
          without it this button can end up hidden behind system UI. */}
      <TouchableOpacity
        style={[styles.logoutBtn, { paddingBottom: spacing.lg + insets.bottom }]}
        onPress={logout}
      >
        <Text style={styles.logoutText}>{t('logout')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  languageSection: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.sm,
  },
  langChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoutBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  logoutText: { color: colors.danger, fontWeight: '600', fontSize: 14 },
  statusBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.accentBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statusText: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
});
