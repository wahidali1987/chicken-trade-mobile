import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '../supabase/client';

// Best-effort only — telemetry must never break or slow down the app
// it's trying to observe. Every call swallows its own errors and is
// fire-and-forget (no await needed by callers, no offline queueing —
// a missed event while offline is an acceptable gap for analytics).
export function logEvent(eventName, { traderId, actorRole, meta } = {}) {
  supabase
    .from('analytics_events')
    .insert({
      trader_id: traderId || null,
      actor_role: actorRole || null,
      event_name: eventName,
      meta: meta || null,
    })
    .then(() => {}, () => {});
}

export function logError(error, { traderId, actorRole, screen } = {}) {
  supabase
    .from('error_logs')
    .insert({
      trader_id: traderId || null,
      actor_role: actorRole || null,
      message: String(error?.message || error || 'Unknown error'),
      stack: error?.stack || null,
      context: {
        screen: screen || null,
        appVersion: Constants.expoConfig?.version || null,
        platform: Platform.OS,
      },
    })
    .then(() => {}, () => {});
}
