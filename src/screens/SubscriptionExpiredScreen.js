import React, { useEffect } from 'react';
import { View, Text, Linking, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { colors, spacing, type } from '../theme';
import { logEvent } from '../utils/telemetry';

// Shown once per login right when the trader's subscription is found
// expired — before they land on the (now read-only) app. "Skip" just
// dismisses it for this session; the read-only restrictions themselves
// are enforced everywhere else regardless, so skipping is safe.
export default function SubscriptionExpiredScreen() {
  const { t, supportContact, dismissSubscriptionWarning, traderId, session } = useApp();

  useEffect(() => {
    logEvent('subscription_expired_seen', { traderId, actorRole: session?.role });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openWhatsApp = () => {
    if (!supportContact.whatsapp) return;
    const digits = supportContact.whatsapp.replace(/[^\d]/g, '');
    Linking.openURL(`https://wa.me/${digits}`);
  };

  const openCall = () => {
    if (!supportContact.phone) return;
    Linking.openURL(`tel:${supportContact.phone}`);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
        <Text style={{ fontSize: 40, marginBottom: spacing.md }}>{'⚠️'}</Text>
        <Text style={[type.h1, { textAlign: 'center', marginBottom: spacing.sm }]}>
          {t('subExpired_title')}
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.textSecondary, marginBottom: spacing.xl }]}>
          {t('subExpired_body')}
        </Text>

        {supportContact.whatsapp ? (
          <TouchableOpacity
            onPress={openWhatsApp}
            style={{
              backgroundColor: colors.success,
              paddingVertical: 14,
              paddingHorizontal: spacing.xl,
              borderRadius: 10,
              marginBottom: spacing.sm,
              width: '100%',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('subExpired_whatsapp')}</Text>
          </TouchableOpacity>
        ) : null}

        {supportContact.phone ? (
          <TouchableOpacity
            onPress={openCall}
            style={{
              backgroundColor: colors.accent,
              paddingVertical: 14,
              paddingHorizontal: spacing.xl,
              borderRadius: 10,
              marginBottom: spacing.lg,
              width: '100%',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('subExpired_call')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity onPress={dismissSubscriptionWarning} style={{ marginTop: spacing.md }}>
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
            {t('subExpired_skip')}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
