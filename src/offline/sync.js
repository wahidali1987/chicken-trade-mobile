import { supabase } from '../supabase/client';
import {
  getPendingRows,
  clearPending,
  mergePulledFarmers,
  mergePulledCustomers,
  mergePulledStaff,
  mergePulledOrders,
  finalizeOrderAfterSync,
  finalizeFarmerAfterSync,
  finalizeCustomerAfterSync,
  finalizeStaffAfterSync,
  pickExtra,
  FARMER_CORE_FIELDS,
  CUSTOMER_CORE_FIELDS,
} from '../db/localDb';

function orderPayload(order) {
  const { id, date, status, ...rest } = order;
  return rest;
}

function unionIds(a, b) {
  return Array.from(new Set([...(a || []), ...(b || [])]));
}

// Merges two copies of the same id-keyed array (payment entries, weighing
// readings, expenses) so an entry added on ANOTHER device between our last
// pull and this push survives instead of being silently wiped out by a
// whole-row overwrite — see the multi-device conflict note in sync.js's
// pushOrders/pushPartyPayments. `local` wins when the same id exists on
// both sides (it's the edit actually in flight right now); anything else
// present on either side is kept — EXCEPT an id in `deletedIds`: that one
// was deliberately removed (by this device or another) and must not come
// back just because the other side's copy still has it. Entries from
// before ids existed (no `id` at all) can't be matched and are only kept
// from the local side, to avoid duplicating them.
function mergeById(localArr, remoteArr, deletedIds) {
  const deleted = deletedIds instanceof Set ? deletedIds : new Set(deletedIds || []);
  const local = Array.isArray(localArr) ? localArr : [];
  const remote = Array.isArray(remoteArr) ? remoteArr : [];
  const byId = new Map();
  remote.forEach((item) => item && item.id && !deleted.has(item.id) && byId.set(item.id, item));
  local.forEach((item) => item && item.id && !deleted.has(item.id) && byId.set(item.id, item));
  const withoutIds = local.filter((item) => item && !item.id);
  return [...byId.values(), ...withoutIds].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

function mergeLines(localLines, remoteLines, keyField, deletedIds) {
  const local = Array.isArray(localLines) ? localLines : [];
  const remote = Array.isArray(remoteLines) ? remoteLines : [];
  const remoteByKey = new Map(remote.map((l) => [l[keyField], l]));
  const seen = new Set();
  const merged = local.map((line) => {
    seen.add(line[keyField]);
    const remoteLine = remoteByKey.get(line[keyField]);
    if (!remoteLine) return line;
    return {
      ...remoteLine,
      ...line,
      weighings: mergeById(line.weighings, remoteLine.weighings, deletedIds),
      dharaPhotos: mergeById(line.dharaPhotos, remoteLine.dharaPhotos, deletedIds),
    };
  });
  remote.forEach((remoteLine) => {
    if (!seen.has(remoteLine[keyField])) merged.push(remoteLine);
  });
  return merged;
}

function mergeOrderData(localOrder, remoteData) {
  if (!remoteData) return localOrder;
  // Tombstones union forward forever (both sides now know about every
  // delete either of them has made) — see removeWeighing/removeExpense
  // in AppContext.js, which add to this list instead of just filtering
  // the entry out.
  const deletedIds = unionIds(localOrder.deletedIds, remoteData.deletedIds);
  return {
    ...localOrder,
    deletedIds,
    farmerLines: mergeLines(localOrder.farmerLines, remoteData.farmerLines, 'farmerId', deletedIds),
    customerLines: mergeLines(localOrder.customerLines, remoteData.customerLines, 'customerId', deletedIds),
    expenses: mergeById(localOrder.expenses, remoteData.expenses, deletedIds),
  };
}

// Push every locally-changed row to Supabase. Orders and party payments
// get a conflict-aware merge first (see mergeById/mergeOrderData above);
// one row failing (e.g. this one push call happens to lose network
// mid-way) doesn't block the rest.
async function pushOrders(traderId) {
  const pending = getPendingRows('orders');
  for (const order of pending) {
    const { data: remoteRow } = await supabase
      .from('orders')
      .select('data')
      .eq('id', order.id)
      .eq('trader_id', traderId)
      .maybeSingle();
    const toPush = remoteRow ? mergeOrderData(order, remoteRow.data || {}) : order;
    const { error } = await supabase
      .from('orders')
      .upsert({ trader_id: traderId, id: toPush.id, date: toPush.date, status: toPush.status, data: orderPayload(toPush) });
    if (!error) {
      finalizeOrderAfterSync(toPush);
      clearPending('orders', order.id);
    }
  }
}

async function pushPartyPayments(table, traderId, toRow) {
  const pending = getPendingRows(table);
  const finalize = table === 'farmers' ? finalizeFarmerAfterSync : finalizeCustomerAfterSync;
  for (const row of pending) {
    const { data: remoteRow } = await supabase
      .from(table)
      .select('payments, deleted_payment_ids')
      .eq('id', row.id)
      .eq('trader_id', traderId)
      .maybeSingle();
    let toPush = row;
    if (remoteRow) {
      const deletedPaymentIds = unionIds(row.deletedPaymentIds, remoteRow.deleted_payment_ids);
      toPush = {
        ...row,
        payments: mergeById(row.payments, remoteRow.payments, deletedPaymentIds),
        deletedPaymentIds,
      };
    }
    const { error } = await supabase.from(table).upsert({ trader_id: traderId, ...toRow(toPush) });
    if (!error) {
      finalize(toPush);
      clearPending(table, row.id);
    }
  }
}

// Staff carries TWO id-keyed arrays that need the same merge-on-push
// treatment as a farmer/customer's `payments` (see pushPartyPayments) —
// `earnings` (days/months worked) and `payments` (money actually handed
// over) — each with its own tombstone list, so neither one's add/delete
// on one device gets clobbered by a whole-row overwrite from another.
async function pushStaffPayroll(traderId) {
  const pending = getPendingRows('staff');
  for (const row of pending) {
    const { data: remoteRow } = await supabase
      .from('staff')
      .select('earnings, deleted_earning_ids, payments, deleted_payment_ids')
      .eq('id', row.id)
      .eq('trader_id', traderId)
      .maybeSingle();
    let toPush = row;
    if (remoteRow) {
      const deletedEarningIds = unionIds(row.deletedEarningIds, remoteRow.deleted_earning_ids);
      const deletedPaymentIds = unionIds(row.deletedPaymentIds, remoteRow.deleted_payment_ids);
      toPush = {
        ...row,
        earnings: mergeById(row.earnings, remoteRow.earnings, deletedEarningIds),
        deletedEarningIds,
        payments: mergeById(row.payments, remoteRow.payments, deletedPaymentIds),
        deletedPaymentIds,
      };
    }
    const { error } = await supabase.from('staff').upsert({
      trader_id: traderId,
      id: toPush.id,
      name: toPush.name,
      mobile: toPush.mobile,
      role: toPush.role,
      active: toPush.active,
      pay_type: toPush.payType,
      pay_rate: toPush.rate || 0,
      earnings: toPush.earnings || [],
      deleted_earning_ids: toPush.deletedEarningIds || [],
      payments: toPush.payments || [],
      deleted_payment_ids: toPush.deletedPaymentIds || [],
    });
    if (!error) {
      finalizeStaffAfterSync(toPush);
      clearPending('staff', row.id);
    }
  }
}

export async function pushPending(traderId) {
  await pushPartyPayments('farmers', traderId, (f) => ({
    id: f.id,
    name: f.name,
    mobile: f.mobile,
    area: f.area,
    district: f.district,
    state: f.state,
    pincode: f.pincode,
    default_rate: f.defaultRate,
    archived: f.archived,
    payments: f.payments || [],
    deleted_payment_ids: f.deletedPaymentIds || [],
    extra: pickExtra(f, FARMER_CORE_FIELDS),
  }));
  await pushPartyPayments('customers', traderId, (c) => ({
    id: c.id,
    name: c.name,
    mobile: c.mobile,
    address: c.address,
    district: c.district,
    state: c.state,
    pincode: c.pincode,
    default_rate: c.defaultRate,
    archived: c.archived,
    payments: c.payments || [],
    deleted_payment_ids: c.deletedPaymentIds || [],
    extra: pickExtra(c, CUSTOMER_CORE_FIELDS),
  }));
  await pushOrders(traderId);
  // Staff creation always happens online-only (edge function); only
  // edits (name/role/active toggle, pay type/rate, earnings, payments)
  // can be queued offline.
  await pushStaffPayroll(traderId);
}

// Explicit trader_id filter on every pull — defense in depth on top of
// Supabase RLS, not a replacement for it. RLS is what actually stops a
// malicious client bypassing the app and calling the API directly; this
// filter just means a single RLS misconfiguration on any one of these
// tables doesn't instantly turn into "every trader downloads everyone
// else's farmers/customers/orders" the next time the app syncs.
export async function pullAll(traderId) {
  const [{ data: farmers }, { data: customers }, { data: staff }, { data: orders }] = await Promise.all([
    supabase.from('farmers').select('*').eq('trader_id', traderId),
    supabase.from('customers').select('*').eq('trader_id', traderId),
    supabase.from('staff').select('*').eq('trader_id', traderId),
    supabase.from('orders').select('*').eq('trader_id', traderId),
  ]);
  mergePulledFarmers((farmers || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, area: r.area, district: r.district,
    state: r.state, pincode: r.pincode, defaultRate: r.default_rate, archived: r.archived,
    payments: r.payments || [], deletedPaymentIds: r.deleted_payment_ids || [],
    ...(r.extra || {}),
  })));
  mergePulledCustomers((customers || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, address: r.address, district: r.district,
    state: r.state, pincode: r.pincode, defaultRate: r.default_rate, archived: r.archived,
    payments: r.payments || [], deletedPaymentIds: r.deleted_payment_ids || [],
    ...(r.extra || {}),
  })));
  mergePulledStaff((staff || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, role: r.role, active: r.active,
    payType: r.pay_type, rate: r.pay_rate, earnings: r.earnings || [], payments: r.payments || [],
    deletedEarningIds: r.deleted_earning_ids || [], deletedPaymentIds: r.deleted_payment_ids || [],
  })));
  mergePulledOrders((orders || []).map((r) => ({ id: r.id, date: r.date, status: r.status, ...r.data })));
}

export async function runSync(traderId) {
  await pushPending(traderId);
  await pullAll(traderId);
}
