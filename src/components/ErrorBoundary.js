import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, type } from '../theme';
import { logError } from '../utils/telemetry';
import { getTelemetryContext } from '../utils/telemetryContext';

// Catches errors thrown during React's own render/commit phase (the
// ones the global JS-error handler never sees). Without this, a render
// crash is a blank white screen with no record of what happened.
export default class ErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    logError(error, { ...getTelemetryContext(), screen: 'render_crash' });
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
            <Text style={{ fontSize: 40, marginBottom: spacing.md }}>{'⚠️'}</Text>
            <Text style={[type.h1, { textAlign: 'center', marginBottom: spacing.sm }]}>
              Kuch galat ho gaya
            </Text>
            <Text style={[type.body, { textAlign: 'center', color: colors.textSecondary, marginBottom: spacing.xl }]}>
              App band karke dobara kholein.
            </Text>
            <TouchableOpacity
              onPress={() => this.setState({ hasError: false })}
              style={{ backgroundColor: colors.accent, paddingVertical: 14, paddingHorizontal: spacing.xl, borderRadius: 10 }}
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Dobara try karein</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}
