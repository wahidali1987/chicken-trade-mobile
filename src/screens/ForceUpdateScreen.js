import React from 'react';
import { View, Text, Linking, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { colors, spacing, type } from '../theme';

const PACKAGE_NAME = 'com.chickentrade.app';

// Full-screen, unavoidable — rendered instead of the rest of the app
// (even before login) whenever this device's version is below
// app_settings.min_supported_version. Only ever seen when online, since
// that's the only time it can be verified.
export default function ForceUpdateScreen() {
  const { t, forceUpdate } = useApp();

  const openStore = () => {
    // Before the app is live on Play Store, app_settings.update_url can
    // point here instead (e.g. an EAS build page) so this button still
    // goes somewhere useful during testing.
    if (forceUpdate.updateUrl) {
      Linking.openURL(forceUpdate.updateUrl);
      return;
    }
    const url = `market://details?id=${PACKAGE_NAME}`;
    const webUrl = `https://play.google.com/store/apps/details?id=${PACKAGE_NAME}`;
    Linking.openURL(url).catch(() => Linking.openURL(webUrl));
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
        <Text style={{ fontSize: 40, marginBottom: spacing.md }}>{'⬆️'}</Text>
        <Text style={[type.h1, { textAlign: 'center', marginBottom: spacing.sm }]}>
          {t('force_update_title')}
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.textSecondary, marginBottom: spacing.xl }]}>
          {forceUpdate.message || t('force_update_body')}
        </Text>
        <TouchableOpacity
          onPress={openStore}
          style={{
            backgroundColor: colors.accent,
            paddingVertical: 14,
            paddingHorizontal: spacing.xl,
            borderRadius: 10,
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('force_update_button')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
