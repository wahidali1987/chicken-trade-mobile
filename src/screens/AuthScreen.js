import React, { useState } from 'react';
import { View, Text, Image, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { Card, PrimaryButton, LabeledInput } from '../components/UI';
import { colors, spacing, type, radius } from '../theme';
import { getAppVersion } from '../utils/version';

// Prototype-only auth: trader account + staff mobile/password are stored
// on-device (SQLite), there is no server/verification yet. One
// login form for everyone — AppContext.login() checks the entered
// mobile+password against the trader account, then the staff list, and
// whichever matches decides the role; the rest of the app customizes
// itself off that. Staff never sign up here — only the trader creates a
// staff account (Manage Staff screen) and shares the password with them.
export default function AuthScreen() {
  const { signupTrader, login, t } = useApp();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        if (password !== confirmPassword) {
          setError('Password match nahi ho raha');
          return;
        }
        const res = await signupTrader(name.trim(), mobile.trim(), password);
        if (!res.ok) setError(res.error);
      } else {
        const res = await login(mobile.trim(), password);
        if (!res.ok) setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} />
        <Text style={[type.h1, { textAlign: 'center', marginBottom: spacing.xs }]}>{t('appName')}</Text>
        <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.md }]}>
          {mode === 'signup' ? t('auth_traderSignup') : t('auth_loginTitle')}
        </Text>

        <Card>
          {mode === 'signup' && (
            <LabeledInput label={t('field_name')} value={name} onChangeText={setName} placeholder="Aapka naam" />
          )}
          <LabeledInput
            label={t('field_mobile')}
            value={mobile}
            onChangeText={setMobile}
            keyboardType="numeric"
            placeholder="10 digit mobile"
          />
          <LabeledInput
            label={t('field_password')}
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
          />
          {mode === 'signup' && (
            <LabeledInput
              label={t('field_confirmPassword')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm password"
            />
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={{ marginTop: spacing.sm }}>
            <PrimaryButton
              title={
                submitting
                  ? 'Ek minute...'
                  : mode === 'signup'
                    ? t('auth_signupBtn')
                    : t('auth_loginBtn')
              }
              onPress={submit}
              disabled={submitting}
            />
          </View>
        </Card>

        <TouchableOpacity
          style={{ marginTop: spacing.lg }}
          onPress={() => {
            setError('');
            setMode(mode === 'signup' ? 'login' : 'signup');
          }}
        >
          <Text style={styles.switchText}>
            {mode === 'signup'
              ? t('auth_switchToLogin')
              : t('auth_switchToSignup')}
          </Text>
        </TouchableOpacity>

        {mode === 'login' ? (
          <Text style={[type.small, { textAlign: 'center', marginTop: spacing.md }]}>
            Trader ya staff, dono isi form se login karein — mobile + password ke basis pe app khud
            decide kar lega.
          </Text>
        ) : null}

        {getAppVersion() ? (
          <Text style={{ textAlign: 'center', marginTop: spacing.lg, color: colors.textMuted, fontSize: 11 }}>
            {`v${getAppVersion()}`}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  logo: {
    width: 84,
    height: 84,
    borderRadius: radius.lg,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  error: { color: colors.danger, fontSize: 12, marginTop: spacing.xs },
  switchText: { color: colors.accent, textAlign: 'center', fontWeight: '600', fontSize: 13 },
});
