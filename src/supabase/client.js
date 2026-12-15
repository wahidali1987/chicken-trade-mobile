import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Publishable key is safe to embed in the app — it only works because
// every table has Row Level Security policies (see supabase/schema.sql)
// restricting each session to its own trader's rows.
const SUPABASE_URL = 'https://ymdlifpzqetlwbdbjwyq.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_kOab_6xBjfWzGGB3HGja-w_xBETurEe';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
