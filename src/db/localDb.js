import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

// Offline-first local cache/mirror of the trader's Supabase data. Every
// row's id is the SAME uuid Supabase uses (generated on-device for new
// rows) — there's no separate local-vs-remote id mapping to maintain.
// `pending_op` ('insert' | 'update' | null) marks a row as having local
// changes not yet pushed; `updated_at` is a client timestamp used both
// for last-write-wins on pull and to skip overwriting a still-pending
// row when a pull comes in.
const db = SQLite.openDatabaseSync('chickentrade_cache.db');

function ensureColumn(table, column, definition) {
  const cols = db.getAllSync(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initLocalDb() {
  db.execSync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS farmers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT,
      area TEXT,
      district TEXT,
      state TEXT,
      pincode TEXT,
      default_rate REAL,
      archived INTEGER NOT NULL DEFAULT 0,
      pending_op TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT,
      address TEXT,
      district TEXT,
      state TEXT,
      pincode TEXT,
      default_rate REAL,
      archived INTEGER NOT NULL DEFAULT 0,
      pending_op TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT,
      role TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      pending_op TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      data TEXT NOT NULL,
      pending_op TEXT,
      updated_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(date);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  `);
  ['farmers', 'customers', 'staff', 'orders'].forEach((t) => {
    ensureColumn(t, 'pending_op', 'TEXT');
    ensureColumn(t, 'updated_at', 'INTEGER');
  });
  ensureColumn('farmers', 'archived', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('customers', 'archived', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('farmers', 'payments', 'TEXT');
  ensureColumn('customers', 'payments', 'TEXT');
  // Tombstones — ids of payments this device has deleted, kept forever
  // (not just removed from `payments`) so a sync merge never resurrects
  // one that another device's copy still has. See mergeById in
  // offline/sync.js.
  ensureColumn('farmers', 'deleted_payment_ids', 'TEXT');
  ensureColumn('customers', 'deleted_payment_ids', 'TEXT');
  // Catch-all JSON blob for any farmer/customer field that isn't one of
  // the "core" ones above (e.g. birdTypes — which bird types this party
  // deals in, purely informational) — same idea as orders' own `data`
  // column. A future new field rides in here with NO schema change
  // anywhere (local table, Supabase table, or this file): AppContext just
  // starts passing it in the farmer/customer object, and it's
  // automatically picked up by pickExtra below and spread back out by
  // rowToFarmer/rowToCustomer. Only add a real dedicated column for a
  // field that needs to be queried/filtered in SQL directly.
  ensureColumn('farmers', 'extra', 'TEXT');
  ensureColumn('customers', 'extra', 'TEXT');
  // Daily-wage ('roz') vs monthly-salary staff — `pay_rate` is per-day for
  // the former, per-month for the latter. `earnings` is what they've
  // worked/are owed (one entry per day-batch or per month); `payments` is
  // money actually handed over, which can happen any time (mid-month
  // advances), not just at settlement — same shape/tombstone pattern as
  // farmer/customer payments above.
  ensureColumn('staff', 'pay_type', "TEXT NOT NULL DEFAULT 'monthly'");
  ensureColumn('staff', 'pay_rate', 'REAL');
  ensureColumn('staff', 'earnings', 'TEXT');
  ensureColumn('staff', 'payments', 'TEXT');
  ensureColumn('staff', 'deleted_earning_ids', 'TEXT');
  ensureColumn('staff', 'deleted_payment_ids', 'TEXT');
}

// Wipes the cache on logout so the next trader/staff to log in on this
// device never sees a previous account's data.
export function clearLocalDb() {
  db.execSync(`
    DELETE FROM farmers;
    DELETE FROM customers;
    DELETE FROM staff;
    DELETE FROM orders;
  `);
}

function parsePayments(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseExtra(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// Every farmer/customer field NOT in `coreFields` rides in the `extra`
// JSON blob instead of its own column — see the `extra` column note in
// initLocalDb above. Called on every write path (insert/update/merge/
// finalize) against the full farmer/customer object so any extra key
// already on it (from a previous rowToFarmer/rowToCustomer read) survives.
export function pickExtra(obj, coreFields) {
  const core = new Set(coreFields);
  const extra = {};
  Object.keys(obj || {}).forEach((k) => {
    if (!core.has(k)) extra[k] = obj[k];
  });
  return extra;
}

export const FARMER_CORE_FIELDS = ['id', 'name', 'mobile', 'area', 'district', 'state', 'pincode', 'defaultRate', 'archived', 'payments', 'deletedPaymentIds'];
export const CUSTOMER_CORE_FIELDS = ['id', 'name', 'mobile', 'address', 'district', 'state', 'pincode', 'defaultRate', 'archived', 'payments', 'deletedPaymentIds'];

function rowToFarmer(r) {
  return {
    id: r.id,
    name: r.name,
    mobile: r.mobile || '',
    area: r.area || '',
    district: r.district || '',
    state: r.state || '',
    pincode: r.pincode || '',
    defaultRate: Number(r.default_rate) || 0,
    archived: !!r.archived,
    payments: parsePayments(r.payments),
    deletedPaymentIds: parsePayments(r.deleted_payment_ids),
    ...parseExtra(r.extra),
  };
}

function rowToCustomer(r) {
  return {
    id: r.id,
    name: r.name,
    mobile: r.mobile || '',
    address: r.address || '',
    district: r.district || '',
    state: r.state || '',
    pincode: r.pincode || '',
    defaultRate: Number(r.default_rate) || 0,
    archived: !!r.archived,
    payments: parsePayments(r.payments),
    deletedPaymentIds: parsePayments(r.deleted_payment_ids),
    ...parseExtra(r.extra),
  };
}

function rowToStaff(r) {
  return {
    id: r.id,
    name: r.name,
    mobile: r.mobile || '',
    role: r.role,
    active: !!r.active,
    payType: r.pay_type || 'monthly',
    rate: Number(r.pay_rate) || 0,
    earnings: parsePayments(r.earnings),
    payments: parsePayments(r.payments),
    deletedEarningIds: parsePayments(r.deleted_earning_ids),
    deletedPaymentIds: parsePayments(r.deleted_payment_ids),
  };
}

const DEFAULT_VEHICLE = { vehicleNumber: '', ratePerKm: 0, startKm: 0, endKm: 0, totalKm: 0 };

function rowToOrder(r) {
  const data = JSON.parse(r.data);
  return {
    id: r.id,
    date: r.date,
    status: r.status,
    ...data,
    // Orders saved before the Vehicle feature existed have no `vehicle`
    // key at all — every screen assumes order.vehicle.* is always safe
    // to read, so default it here once instead of guarding every call site.
    vehicle: { ...DEFAULT_VEHICLE, ...(data.vehicle || {}) },
  };
}

export function loadAllLocal() {
  const farmers = db.getAllSync('SELECT * FROM farmers ORDER BY name').map(rowToFarmer);
  const customers = db.getAllSync('SELECT * FROM customers ORDER BY name').map(rowToCustomer);
  const staff = db.getAllSync('SELECT * FROM staff ORDER BY name').map(rowToStaff);
  const orders = db.getAllSync('SELECT * FROM orders ORDER BY rowid DESC').map(rowToOrder);
  return { farmers, customers, staff, orders };
}

// ---- farmers ----
export function localInsertFarmer(f) {
  db.runSync(
    `INSERT INTO farmers (id, name, mobile, area, district, state, pincode, default_rate, archived, payments, deleted_payment_ids, extra, pending_op, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'insert', ?)`,
    [f.id, f.name, f.mobile || '', f.area || '', f.district || '', f.state || '', f.pincode || '', f.defaultRate || 0, f.archived ? 1 : 0, JSON.stringify(f.payments || []), JSON.stringify(f.deletedPaymentIds || []), JSON.stringify(pickExtra(f, FARMER_CORE_FIELDS)), Date.now()]
  );
}

export function localUpdateFarmer(id, patch) {
  const current = db.getFirstSync('SELECT * FROM farmers WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToFarmer(current), ...patch };
  db.runSync(
    `UPDATE farmers SET name=?, mobile=?, area=?, district=?, state=?, pincode=?, default_rate=?, archived=?, payments=?, deleted_payment_ids=?, extra=?,
     pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [next.name, next.mobile, next.area, next.district, next.state, next.pincode, next.defaultRate, next.archived ? 1 : 0, JSON.stringify(next.payments || []), JSON.stringify(next.deletedPaymentIds || []), JSON.stringify(pickExtra(next, FARMER_CORE_FIELDS)), Date.now(), id]
  );
}

// ---- customers ----
export function localInsertCustomer(c) {
  db.runSync(
    `INSERT INTO customers (id, name, mobile, address, district, state, pincode, default_rate, archived, payments, deleted_payment_ids, extra, pending_op, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'insert', ?)`,
    [c.id, c.name, c.mobile || '', c.address || '', c.district || '', c.state || '', c.pincode || '', c.defaultRate || 0, c.archived ? 1 : 0, JSON.stringify(c.payments || []), JSON.stringify(c.deletedPaymentIds || []), JSON.stringify(pickExtra(c, CUSTOMER_CORE_FIELDS)), Date.now()]
  );
}

export function localUpdateCustomer(id, patch) {
  const current = db.getFirstSync('SELECT * FROM customers WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToCustomer(current), ...patch };
  db.runSync(
    `UPDATE customers SET name=?, mobile=?, address=?, district=?, state=?, pincode=?, default_rate=?, archived=?, payments=?, deleted_payment_ids=?, extra=?,
     pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [next.name, next.mobile, next.address, next.district, next.state, next.pincode, next.defaultRate, next.archived ? 1 : 0, JSON.stringify(next.payments || []), JSON.stringify(next.deletedPaymentIds || []), JSON.stringify(pickExtra(next, CUSTOMER_CORE_FIELDS)), Date.now(), id]
  );
}

// ---- staff (row cache only — creation always goes straight through the
// online-only create-staff edge function, never queued offline) ----
export function localUpsertStaff(s) {
  db.runSync(
    `INSERT INTO staff (id, name, mobile, role, active, pay_type, pay_rate, earnings, payments, deleted_earning_ids, deleted_payment_ids, pending_op, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, role=excluded.role, active=excluded.active,
       pay_type=excluded.pay_type, pay_rate=excluded.pay_rate, earnings=excluded.earnings, payments=excluded.payments,
       deleted_earning_ids=excluded.deleted_earning_ids, deleted_payment_ids=excluded.deleted_payment_ids, updated_at=excluded.updated_at
     WHERE staff.pending_op IS NULL`,
    [
      s.id,
      s.name,
      s.mobile || '',
      s.role,
      s.active === false ? 0 : 1,
      s.payType || 'monthly',
      s.rate || 0,
      JSON.stringify(s.earnings || []),
      JSON.stringify(s.payments || []),
      JSON.stringify(s.deletedEarningIds || []),
      JSON.stringify(s.deletedPaymentIds || []),
      Date.now(),
    ]
  );
}

export function localUpdateStaff(id, patch) {
  const current = db.getFirstSync('SELECT * FROM staff WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToStaff(current), ...patch };
  db.runSync(
    `UPDATE staff SET name=?, mobile=?, role=?, active=?, pay_type=?, pay_rate=?, earnings=?, payments=?, deleted_earning_ids=?, deleted_payment_ids=?,
     pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [
      next.name,
      next.mobile,
      next.role,
      next.active ? 1 : 0,
      next.payType || 'monthly',
      next.rate || 0,
      JSON.stringify(next.earnings || []),
      JSON.stringify(next.payments || []),
      JSON.stringify(next.deletedEarningIds || []),
      JSON.stringify(next.deletedPaymentIds || []),
      Date.now(),
      id,
    ]
  );
}

// ---- orders ----
function orderPayload(order) {
  const { id, date, status, ...rest } = order;
  return JSON.stringify(rest);
}

export function localInsertOrder(order) {
  db.runSync(
    `INSERT INTO orders (id, date, status, data, pending_op, updated_at) VALUES (?, ?, ?, ?, 'insert', ?)`,
    [order.id, order.date, order.status, orderPayload(order), Date.now()]
  );
}

export function localSaveOrder(order) {
  db.runSync(
    `UPDATE orders SET date=?, status=?, data=?, pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [order.date, order.status, orderPayload(order), Date.now(), order.id]
  );
}

// ---- sync bookkeeping ----
export function getPendingRows(table) {
  const mapper = { farmers: rowToFarmer, customers: rowToCustomer, staff: rowToStaff, orders: rowToOrder }[table];
  return db.getAllSync(`SELECT * FROM ${table} WHERE pending_op IS NOT NULL`).map((r) => ({
    ...mapper(r),
    _pendingOp: r.pending_op,
  }));
}

export function clearPending(table, id) {
  db.runSync(`UPDATE ${table} SET pending_op = NULL WHERE id = ?`, [id]);
}

export function getPendingCount() {
  const count = (t) => db.getFirstSync(`SELECT COUNT(*) as c FROM ${t} WHERE pending_op IS NOT NULL`).c;
  return count('farmers') + count('customers') + count('staff') + count('orders');
}

// Pull merge: never overwrite a row that still has unpushed local
// changes — it'll get reconciled the next time it's successfully pushed.
export function mergePulledFarmers(rows) {
  rows.forEach((f) => {
    db.runSync(
      `INSERT INTO farmers (id, name, mobile, area, district, state, pincode, default_rate, archived, payments, deleted_payment_ids, extra, pending_op, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, area=excluded.area,
       district=excluded.district, state=excluded.state, pincode=excluded.pincode, default_rate=excluded.default_rate,
       archived=excluded.archived, payments=excluded.payments, deleted_payment_ids=excluded.deleted_payment_ids, extra=excluded.extra, updated_at=excluded.updated_at WHERE farmers.pending_op IS NULL`,
      [f.id, f.name, f.mobile || '', f.area || '', f.district || '', f.state || '', f.pincode || '', f.defaultRate || 0, f.archived ? 1 : 0, JSON.stringify(f.payments || []), JSON.stringify(f.deletedPaymentIds || []), JSON.stringify(pickExtra(f, FARMER_CORE_FIELDS)), Date.now()]
    );
  });
}

export function mergePulledCustomers(rows) {
  rows.forEach((c) => {
    db.runSync(
      `INSERT INTO customers (id, name, mobile, address, district, state, pincode, default_rate, archived, payments, deleted_payment_ids, extra, pending_op, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, address=excluded.address,
       district=excluded.district, state=excluded.state, pincode=excluded.pincode, default_rate=excluded.default_rate,
       archived=excluded.archived, payments=excluded.payments, deleted_payment_ids=excluded.deleted_payment_ids, extra=excluded.extra, updated_at=excluded.updated_at WHERE customers.pending_op IS NULL`,
      [c.id, c.name, c.mobile || '', c.address || '', c.district || '', c.state || '', c.pincode || '', c.defaultRate || 0, c.archived ? 1 : 0, JSON.stringify(c.payments || []), JSON.stringify(c.deletedPaymentIds || []), JSON.stringify(pickExtra(c, CUSTOMER_CORE_FIELDS)), Date.now()]
    );
  });
}

export function finalizeStaffAfterSync(s) {
  db.runSync(
    `UPDATE staff SET name=?, mobile=?, role=?, active=?, pay_type=?, pay_rate=?, earnings=?, payments=?, deleted_earning_ids=?, deleted_payment_ids=?,
     pending_op=NULL, updated_at=? WHERE id=?`,
    [
      s.name,
      s.mobile || '',
      s.role,
      s.active ? 1 : 0,
      s.payType || 'monthly',
      s.rate || 0,
      JSON.stringify(s.earnings || []),
      JSON.stringify(s.payments || []),
      JSON.stringify(s.deletedEarningIds || []),
      JSON.stringify(s.deletedPaymentIds || []),
      Date.now(),
      s.id,
    ]
  );
}

export function mergePulledStaff(rows) {
  rows.forEach(localUpsertStaff);
}

export function mergePulledOrders(rows) {
  rows.forEach((o) => {
    db.runSync(
      `INSERT INTO orders (id, date, status, data, pending_op, updated_at) VALUES (?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET date=excluded.date, status=excluded.status, data=excluded.data, updated_at=excluded.updated_at
       WHERE orders.pending_op IS NULL`,
      [o.id, o.date, o.status, orderPayload(o), Date.now()]
    );
  });
}

// ---- multi-device conflict handling ----
//
// Weighing readings and expenses used to have no stable id (only their
// array index), so two devices adding different entries to the same order
// offline had no way to tell their entries apart on sync — whichever
// device pushed last silently wiped the other's entry. Payments already
// had a stable `id` (see addFarmerPayment/addCustomerPayment) and don't
// need this. Runs once at app start; a no-op once every row already has
// ids. Any order it touches gets marked pending so the new ids reach the
// other devices too on the next sync.
export function backfillMissingIds() {
  const rows = db.getAllSync('SELECT * FROM orders');
  rows.forEach((r) => {
    const data = JSON.parse(r.data);
    let changed = false;
    const stampWeighings = (lines) =>
      (lines || []).map((line) => ({
        ...line,
        weighings: (line.weighings || []).map((w) => {
          if (w.id) return w;
          changed = true;
          return { ...w, id: Crypto.randomUUID() };
        }),
      }));
    data.farmerLines = stampWeighings(data.farmerLines);
    data.customerLines = stampWeighings(data.customerLines);
    data.expenses = (data.expenses || []).map((e) => {
      if (e.id) return e;
      changed = true;
      return { ...e, id: Crypto.randomUUID() };
    });
    if (changed) {
      db.runSync(
        `UPDATE orders SET data=?, pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
        [JSON.stringify(data), Date.now(), r.id]
      );
    }
  });
}

// One-time cleanup for orders created while an earlier build of
// removeSubParty used to just hide a deleted sub-farmer/sub-customer
// (clearing/keeping its id on the reading but leaving the group gone) —
// those readings are tagged with a subFarmerId that no longer matches
// any entry in subFarmers/subCustomers, so nothing in the app can show
// them any more, yet they still silently counted toward the order's
// amount/due. Deleting a group now actually deletes its readings (see
// removeSubParty), so this just finishes that same cleanup retroactively
// for data left over from before that change. Runs once at app start; a
// no-op once there's nothing orphaned left.
export function pruneOrphanedWeighings() {
  const rows = db.getAllSync('SELECT * FROM orders');
  rows.forEach((r) => {
    const data = JSON.parse(r.data);
    let changed = false;
    const removedIds = [];
    const pruneLines = (lines, subKey) =>
      (lines || []).map((line) => {
        const validIds = new Set((line[subKey] || []).map((sp) => sp.id));
        const weighings = (line.weighings || []).filter((w) => {
          const keep = !w.subFarmerId || validIds.has(w.subFarmerId);
          if (!keep && w.id) removedIds.push(w.id);
          return keep;
        });
        const dharaPhotos = (line.dharaPhotos || []).filter((p) => {
          const keep = !p.subFarmerId || validIds.has(p.subFarmerId);
          if (!keep && p.id) removedIds.push(p.id);
          return keep;
        });
        if (weighings.length !== (line.weighings || []).length || dharaPhotos.length !== (line.dharaPhotos || []).length) {
          changed = true;
        }
        return { ...line, weighings, dharaPhotos };
      });
    data.farmerLines = pruneLines(data.farmerLines, 'subFarmers');
    data.customerLines = pruneLines(data.customerLines, 'subCustomers');
    if (changed) {
      // Without recording these in `deletedIds` (the same tombstone list
      // removeWeighing/removeExpense use), a later sync merge would just
      // pull the exact same readings back in from a device/server copy
      // that hasn't pruned them yet — which is exactly how this leftover
      // data survived a previous app restart.
      if (removedIds.length) {
        const existingDeleted = data.deletedIds || [];
        data.deletedIds = Array.from(new Set([...existingDeleted, ...removedIds]));
      }
      db.runSync(
        `UPDATE orders SET data=?, pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
        [JSON.stringify(data), Date.now(), r.id]
      );
    }
  });
}

// Writes the fully-resolved (already conflict-merged, by sync.js) version
// of a row back to the local cache and clears its pending flag — used
// only right after that row has actually been pushed successfully, so the
// on-device copy matches what the server now holds instead of the
// pre-merge local copy that was pending.
export function finalizeOrderAfterSync(order) {
  const { id, date, status, ...rest } = order;
  db.runSync(
    `UPDATE orders SET date=?, status=?, data=?, pending_op=NULL, updated_at=? WHERE id=?`,
    [date, status, JSON.stringify(rest), Date.now(), id]
  );
}

export function finalizeFarmerAfterSync(farmer) {
  db.runSync(
    `UPDATE farmers SET name=?, mobile=?, area=?, district=?, state=?, pincode=?, default_rate=?, archived=?, payments=?, deleted_payment_ids=?, extra=?,
     pending_op=NULL, updated_at=? WHERE id=?`,
    [farmer.name, farmer.mobile || '', farmer.area || '', farmer.district || '', farmer.state || '', farmer.pincode || '',
     farmer.defaultRate || 0, farmer.archived ? 1 : 0, JSON.stringify(farmer.payments || []), JSON.stringify(farmer.deletedPaymentIds || []), JSON.stringify(pickExtra(farmer, FARMER_CORE_FIELDS)), Date.now(), farmer.id]
  );
}

export function finalizeCustomerAfterSync(customer) {
  db.runSync(
    `UPDATE customers SET name=?, mobile=?, address=?, district=?, state=?, pincode=?, default_rate=?, archived=?, payments=?, deleted_payment_ids=?, extra=?,
     pending_op=NULL, updated_at=? WHERE id=?`,
    [customer.name, customer.mobile || '', customer.address || '', customer.district || '', customer.state || '', customer.pincode || '',
     customer.defaultRate || 0, customer.archived ? 1 : 0, JSON.stringify(customer.payments || []), JSON.stringify(customer.deletedPaymentIds || []), JSON.stringify(pickExtra(customer, CUSTOMER_CORE_FIELDS)), Date.now(), customer.id]
  );
}
