import { supabase } from './client';

// Supabase Auth needs an email; the app's login UX is mobile+password
// only, so every account gets a synthetic, never-shown email derived
// from its mobile number. Mobile numbers must therefore be globally
// unique across all traders/staff on this project (which they already
// are in practice — real phone numbers).
function mobileToEmail(mobile) {
  return `${mobile.trim()}@chickentrade.internal`;
}

export async function signUpTrader(name, mobile, password) {
  const email = mobileToEmail(mobile);
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { ok: false, error: error.message };
  const userId = data.user?.id;
  if (!userId) return { ok: false, error: 'Signup fail ho gaya, dobara try karein' };

  const { error: insertError } = await supabase
    .from('traders')
    .insert({ id: userId, name, mobile });
  if (insertError) {
    return { ok: false, error: insertError.message.includes('unique') ? 'Ye mobile number pehle se registered hai' : insertError.message };
  }
  return { ok: true };
}

export async function loginWithMobile(mobile, password) {
  const email = mobileToEmail(mobile);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: 'Mobile ya password galat hai' };

  const userId = data.user.id;
  const { data: trader } = await supabase.from('traders').select('*').eq('id', userId).maybeSingle();
  if (trader) {
    return { ok: true, role: 'trader', traderAccount: { name: trader.name, mobile: trader.mobile } };
  }

  const { data: staffRow } = await supabase.from('staff').select('*').eq('id', userId).maybeSingle();
  if (staffRow) {
    if (staffRow.active === false) {
      await supabase.auth.signOut();
      return { ok: false, error: 'Ye account deactivate ho chuka hai. Trader se baat karein.' };
    }
    return { ok: true, role: 'staff', staffId: staffRow.id };
  }

  await supabase.auth.signOut();
  return { ok: false, error: 'Account nahi mila' };
}

export async function logoutAuth() {
  await supabase.auth.signOut();
}

export async function getActiveSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}
