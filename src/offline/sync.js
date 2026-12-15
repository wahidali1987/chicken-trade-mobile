import { supabase } from '../supabase/client';
import {
  getPendingRows,
  clearPending,
  mergePulledFarmers,
  mergePulledCustomers,
  mergePulledStaff,
  mergePulledOrders,
} from '../db/localDb';

function orderPayload(order) {
  const { id, date, status, ...rest } = order;
  return rest;
}

// Push every locally-changed row to Supabase (upsert on id covers both
// the first-time-created and edited-since-last-sync cases), then clear
// its pending flag once it lands. One row failing (e.g. this one push
// call happens to lose network mid-way) doesn't block the rest.
async function pushTable(table, traderId, toRow) {
  const pending = getPendingRows(table);
  for (const row of pending) {
    const { error } = await supabase.from(table).upsert({ trader_id: traderId, ...toRow(row) });
    if (!error) clearPending(table, row.id);
  }
}

export async function pushPending(traderId) {
  await pushTable('farmers', traderId, (f) => ({
    id: f.id,
    name: f.name,
    mobile: f.mobile,
    area: f.area,
    district: f.district,
    state: f.state,
    pincode: f.pincode,
    default_rate: f.defaultRate,
  }));
  await pushTable('customers', traderId, (c) => ({
    id: c.id,
    name: c.name,
    mobile: c.mobile,
    address: c.address,
    district: c.district,
    state: c.state,
    pincode: c.pincode,
    default_rate: c.defaultRate,
  }));
  await pushTable('orders', traderId, (o) => ({
    id: o.id,
    date: o.date,
    status: o.status,
    data: orderPayload(o),
  }));
  // Staff creation always happens online-only (edge function); only
  // edits (name/role/active toggle) can be queued offline.
  const pendingStaff = getPendingRows('staff');
  for (const s of pendingStaff) {
    const { error } = await supabase
      .from('staff')
      .update({ name: s.name, mobile: s.mobile, role: s.role, active: s.active })
      .eq('id', s.id);
    if (!error) clearPending('staff', s.id);
  }
}

export async function pullAll() {
  const [{ data: farmers }, { data: customers }, { data: staff }, { data: orders }] = await Promise.all([
    supabase.from('farmers').select('*'),
    supabase.from('customers').select('*'),
    supabase.from('staff').select('*'),
    supabase.from('orders').select('*'),
  ]);
  mergePulledFarmers((farmers || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, area: r.area, district: r.district,
    state: r.state, pincode: r.pincode, defaultRate: r.default_rate,
  })));
  mergePulledCustomers((customers || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, address: r.address, district: r.district,
    state: r.state, pincode: r.pincode, defaultRate: r.default_rate,
  })));
  mergePulledStaff((staff || []).map((r) => ({
    id: r.id, name: r.name, mobile: r.mobile, role: r.role, active: r.active,
  })));
  mergePulledOrders((orders || []).map((r) => ({ id: r.id, date: r.date, status: r.status, ...r.data })));
}

export async function runSync(traderId) {
  await pushPending(traderId);
  await pullAll();
}
