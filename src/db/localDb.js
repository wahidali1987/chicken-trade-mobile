import * as SQLite from 'expo-sqlite';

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
  };
}

function rowToStaff(r) {
  return {
    id: r.id,
    name: r.name,
    mobile: r.mobile || '',
    role: r.role,
    active: !!r.active,
  };
}

function rowToOrder(r) {
  return { id: r.id, date: r.date, status: r.status, ...JSON.parse(r.data) };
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
    `INSERT INTO farmers (id, name, mobile, area, district, state, pincode, default_rate, pending_op, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'insert', ?)`,
    [f.id, f.name, f.mobile || '', f.area || '', f.district || '', f.state || '', f.pincode || '', f.defaultRate || 0, Date.now()]
  );
}

export function localUpdateFarmer(id, patch) {
  const current = db.getFirstSync('SELECT * FROM farmers WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToFarmer(current), ...patch };
  db.runSync(
    `UPDATE farmers SET name=?, mobile=?, area=?, district=?, state=?, pincode=?, default_rate=?,
     pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [next.name, next.mobile, next.area, next.district, next.state, next.pincode, next.defaultRate, Date.now(), id]
  );
}

// ---- customers ----
export function localInsertCustomer(c) {
  db.runSync(
    `INSERT INTO customers (id, name, mobile, address, district, state, pincode, default_rate, pending_op, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'insert', ?)`,
    [c.id, c.name, c.mobile || '', c.address || '', c.district || '', c.state || '', c.pincode || '', c.defaultRate || 0, Date.now()]
  );
}

export function localUpdateCustomer(id, patch) {
  const current = db.getFirstSync('SELECT * FROM customers WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToCustomer(current), ...patch };
  db.runSync(
    `UPDATE customers SET name=?, mobile=?, address=?, district=?, state=?, pincode=?, default_rate=?,
     pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [next.name, next.mobile, next.address, next.district, next.state, next.pincode, next.defaultRate, Date.now(), id]
  );
}

// ---- staff (row cache only — creation always goes straight through the
// online-only create-staff edge function, never queued offline) ----
export function localUpsertStaff(s) {
  db.runSync(
    `INSERT INTO staff (id, name, mobile, role, active, pending_op, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, role=excluded.role, active=excluded.active, updated_at=excluded.updated_at
     WHERE staff.pending_op IS NULL`,
    [s.id, s.name, s.mobile || '', s.role, s.active === false ? 0 : 1, Date.now()]
  );
}

export function localUpdateStaff(id, patch) {
  const current = db.getFirstSync('SELECT * FROM staff WHERE id = ?', [id]);
  if (!current) return;
  const next = { ...rowToStaff(current), ...patch };
  db.runSync(
    `UPDATE staff SET name=?, mobile=?, role=?, active=?, pending_op = COALESCE(pending_op, 'update'), updated_at=? WHERE id=?`,
    [next.name, next.mobile, next.role, next.active ? 1 : 0, Date.now(), id]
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
      `INSERT INTO farmers (id, name, mobile, area, district, state, pincode, default_rate, pending_op, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, area=excluded.area,
       district=excluded.district, state=excluded.state, pincode=excluded.pincode, default_rate=excluded.default_rate,
       updated_at=excluded.updated_at WHERE farmers.pending_op IS NULL`,
      [f.id, f.name, f.mobile || '', f.area || '', f.district || '', f.state || '', f.pincode || '', f.defaultRate || 0, Date.now()]
    );
  });
}

export function mergePulledCustomers(rows) {
  rows.forEach((c) => {
    db.runSync(
      `INSERT INTO customers (id, name, mobile, address, district, state, pincode, default_rate, pending_op, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, mobile=excluded.mobile, address=excluded.address,
       district=excluded.district, state=excluded.state, pincode=excluded.pincode, default_rate=excluded.default_rate,
       updated_at=excluded.updated_at WHERE customers.pending_op IS NULL`,
      [c.id, c.name, c.mobile || '', c.address || '', c.district || '', c.state || '', c.pincode || '', c.defaultRate || 0, Date.now()]
    );
  });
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
