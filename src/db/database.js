import * as SQLite from 'expo-sqlite';

// All trader/business data now lives in Supabase (see src/supabase/*).
// This local database is only for tiny device-only settings — right now
// just the chosen UI language — that have nothing to do with a trader's
// account and shouldn't need a network round-trip to read.
const db = SQLite.openDatabaseSync('chickentrade.db');

export function initDatabase() {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);
}

export function getConfig(key) {
  const row = db.getFirstSync('SELECT value FROM app_config WHERE key = ?', [key]);
  return row ? row.value : null;
}

export function setConfig(key, value) {
  db.runSync('INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)', [key, value]);
}
