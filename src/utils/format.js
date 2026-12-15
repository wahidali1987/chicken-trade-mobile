// Order ids are full Supabase uuids now (too long for a listing row) —
// shown to traders/staff as just the last 6 characters, uppercased, the
// same short-code style the old local-only 6-digit ids had. Never use
// this for lookups/navigation — only the full id is unique.
export function shortOrderId(id) {
  return String(id).slice(-6).toUpperCase();
}
