import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import { useApp } from '../context/AppContext';
import { colors, spacing, type } from '../theme';

// Shown whenever the app opens/returns to foreground with app-lock turned
// on — gates the real screens behind the phone's own fingerprint/face/PIN
// (never the trader's app password), so it works fully offline. Prompts
// automatically on mount and again whenever the trader taps "Unlock".
export default function AppLockScreen() {
  const { t, unlock, logout } = useApp();
  const [error, setError] = useState(false);

  const tryUnlock = async () => {
    setError(false);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: t('appLock_promptMessage'),
        cancelLabel: t('btn_cancel'),
        disableDeviceFallback: false,
      });
      if (result.success) {
        unlock();
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    }
  };

  useEffect(() => {
    tryUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
        <Text style={{ fontSize: 48, marginBottom: spacing.md }}>{'🔒'}</Text>
        <Text style={[type.h1, { textAlign: 'center', marginBottom: spacing.sm }]}>{t('appLock_title')}</Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.textSecondary, marginBottom: spacing.xl }]}>
          {t('appLock_body')}
        </Text>

        {error ? (
          <Text style={{ color: colors.danger, fontSize: 13, marginBottom: spacing.md, textAlign: 'center' }}>
            {t('appLock_failed')}
          </Text>
        ) : null}

        <TouchableOpacity
          onPress={tryUnlock}
          style={{
            backgroundColor: colors.accent,
            paddingVertical: 14,
            paddingHorizontal: spacing.xl,
            borderRadius: 10,
            width: '100%',
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('appLock_unlockButton')}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={logout} style={{ marginTop: spacing.lg }}>
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>{t('logout')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
