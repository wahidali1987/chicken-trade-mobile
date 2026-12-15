import React from 'react';
import { View, Text, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, StatBox, ScreenHeader } from '../components/UI';
import { colors, spacing, type } from '../theme';

function formatTime(ts) {
  if (!ts) return 'Kabhi nahi';
  return new Date(ts).toLocaleString('en-IN');
}

// Everything already saves locally instantly and syncs to Supabase in
// the background whenever the device is online — this screen is just
// visibility into that (pending count, last sync time) plus a manual
// "Sync now" for when the trader wants to force it right away.
export default function SyncScreen() {
  const { isOnline, pendingCount, lastSyncedAt, syncing, syncNow, t } = useApp();

  const sync = async () => {
    try {
      await syncNow();
    } catch (e) {
      Alert.alert('Sync fail ho gaya', e.message || 'Dobara try karein');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScreenHeader title={t('sync_title')} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl }}>
        <Card>
          <Text style={[type.body, { color: isOnline ? colors.success : colors.danger, fontWeight: '600' }]}>
            {isOnline ? 'Online' : 'Offline'}
          </Text>
          <Text style={[type.small, { marginTop: spacing.xs }]}>
            Sab kuch pehle isi phone pe save hota hai, phir jab internet ho tab automatically Supabase
            pe sync ho jata hai. Neeche button se turant sync bhi kar sakte hain.
          </Text>
        </Card>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <StatBox label={t('sync_pending')} value={String(pendingCount)} />
          <StatBox label={t('sync_lastSync')} value={formatTime(lastSyncedAt)} />
        </View>

        <PrimaryButton
          title={syncing ? t('sync_syncing') : t('sync_now')}
          onPress={sync}
          disabled={syncing || !isOnline}
        />
        {!isOnline ? (
          <Text style={[type.small, { textAlign: 'center', color: colors.textMuted }]}>
            Internet aane pe ye khud-ba-khud sync ho jayega.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
