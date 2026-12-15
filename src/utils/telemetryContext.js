// Shared "who's currently logged in" snapshot for telemetry call sites
// that can't reach React context — the global crash handler and the
// class-based ErrorBoundary. AppContext keeps this updated on every
// session/traderId change.
let current = { traderId: null, actorRole: null };

export function setTelemetryContext(ctx) {
  current = { ...current, ...ctx };
}

export function getTelemetryContext() {
  return current;
}
