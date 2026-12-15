import Constants, { ExecutionEnvironment } from 'expo-constants';

// In Expo Go, nativeAppVersion is the Expo Go CLIENT app's own version
// (e.g. "57.0.9" for the SDK 57 client) — not this app's — so expoConfig
// must come first there. In a standalone/EAS build there is no such
// client to be confused with, and expoConfig itself can read as
// undefined right after cold start (no expo-updates/runtimeVersion
// configured), so nativeAppVersion — the real embedded versionName —
// comes first instead.
export function getAppVersion() {
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  return isExpoGo
    ? Constants.expoConfig?.version || Constants.nativeAppVersion || null
    : Constants.nativeAppVersion || Constants.expoConfig?.version || null;
}

// Simple semver-ish comparison ("1.2.10" > "1.2.9") — good enough for
// plain MAJOR.MINOR.PATCH strings, which is all app.json's version ever is.
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

export function isVersionBelow(current, minRequired) {
  return compareVersions(current, minRequired) < 0;
}
