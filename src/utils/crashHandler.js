import { logError } from './telemetry';
import { getTelemetryContext } from './telemetryContext';

// Catches JS exceptions that escape React's render tree (async code,
// event handlers, timers) — the ones an ErrorBoundary never sees.
export function installGlobalErrorHandler() {
  const defaultHandler = global.ErrorUtils?.getGlobalHandler?.();
  if (!global.ErrorUtils?.setGlobalHandler) return;

  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    logError(error, { ...getTelemetryContext(), screen: isFatal ? 'fatal_crash' : 'unhandled_error' });
    if (defaultHandler) defaultHandler(error, isFatal);
  });
}
