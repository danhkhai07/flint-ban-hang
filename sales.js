// Flint Bán hàng engine: customers, quotes, orders, deliveries, receipts and receivables.
// Runs on the SAME database as the Flint Kho engine: delivering an order posts a real Kho issue document (PX),
// so stock, cost and the stock ledger are always Kho's own numbers.
// Delivery progress, paid amounts and debt are derived, never stored: cancelling the PX in Kho updates the order by itself.
import { createEngine, csvCell, HttpError } from './kho/engine.js';
import { createExtras } from './sales-extra.js';

const bad = (message) => new HttpError(400, message);
const stale = () => new HttpError(409, 'Đơn vừa được người khác sửa. Tải lại rồi thử lại.');
const missing = () => new HttpError(404, 'Không tìm thấy.');
const ok = (status, body) => ({ status, body });
const csv = (rows) => ({ status: 200, body: '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), type: 'text/csv; charset=utf-8' });
const normalize = (v) => (v ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const sum = (rows, fn) => rows.reduce((s, r) => s + fn(r), 0);
const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };

const MOVE_ORDER = { delivery: 0, collect: 1, return: 2, refund: 3 };
export { HttpError };

export function createSales({ db, config, seed, demoEnabled, imageUrls = false }) {
  // Kho seeds its master data; stock documents are replayed below together with the orders, in date order.
  const kho = createEngine({ db, config, seed: seed && { ...seed, documents: [] }, demoEnabled });
  const { one, all, run, tx } = kho;
  const scope = { shift: null }; // what the running request belongs to, set by platform.js
  const qtyScale = 10 ** (config.quantityDecimals ?? 0);
  const roundQty = (n) => Math.round(n * qtyScale) / qtyScale;

  db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
    contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    tax_code TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', group_id TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '', opening_receivable INTEGER NOT NULL DEFAULT 0, credit_limit INTEGER NOT NULL DEFAULT 0,
    term_days INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sales_docs (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('quote','order')), number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('draft','sent','accepted','rejected','confirmed','cancelled')),
    customer_id TEXT NOT NULL REFERENCES customers(id), warehouse_id TEXT REFERENCES warehouses(id),
    quote_id TEXT REFERENCES sales_docs(id), salesperson TEXT NOT NULL DEFAULT '', channel TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', occurred_at TEXT NOT NULL,
    valid_until TEXT NOT NULL DEFAULT '', expected_at TEXT NOT NULL DEFAULT '', term_days INTEGER NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0, tax_rate REAL NOT NULL DEFAULT 0,
    tax INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, closed_at TEXT);
  CREATE INDEX IF NOT EXISTS sales_docs_kind ON sales_docs(kind, occurred_at DESC);
  CREATE INDEX IF NOT EXISTS sales_docs_customer ON sales_docs(customer_id);
  CREATE TABLE IF NOT EXISTS sales_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id TEXT NOT NULL REFERENCES sales_docs(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items(id), qty REAL NOT NULL, unit_price INTEGER NOT NULL,
    discount_pct REAL NOT NULL DEFAULT 0, amount INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sales_lines_doc ON sales_lines(doc_id);
  CREATE TABLE IF NOT EXISTS order_issues (
    document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES sales_docs(id));
  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('collect','refund')),
    customer_id TEXT NOT NULL REFERENCES customers(id), order_id TEXT REFERENCES sales_docs(id),
    amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', occurred_at TEXT NOT NULL,
    cancelled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS receipts_customer ON receipts(customer_id);
  CREATE TABLE IF NOT EXISTS sales_returns (
    id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL REFERENCES sales_docs(id),
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id), reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
    goods INTEGER NOT NULL, tax INTEGER NOT NULL, deduction INTEGER NOT NULL DEFAULT 0, deduction_note TEXT NOT NULL DEFAULT '',
    total INTEGER NOT NULL, debt_offset INTEGER NOT NULL, salesperson TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS sales_returns_order ON sales_returns(order_id);
  CREATE TABLE IF NOT EXISTS sales_return_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, return_id TEXT NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items(id), qty REAL NOT NULL, amount INTEGER NOT NULL, unit_cost INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sales_return_lines_return ON sales_return_lines(return_id);
  CREATE INDEX IF NOT EXISTS order_issues_order ON order_issues(order_id);
  CREATE INDEX IF NOT EXISTS receipts_order ON receipts(order_id);
  CREATE TABLE IF NOT EXISTS book_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT, customer_id TEXT);
  CREATE TABLE IF NOT EXISTS return_moves (ledger_id INTEGER PRIMARY KEY, return_id TEXT NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE);
`);
  // columns added after the first release
  for (const [table, column, type] of [['receipts', 'return_id', 'TEXT REFERENCES sales_returns(id)'], ['sales_lines', 'note', "TEXT NOT NULL DEFAULT ''"],
    ['sales_docs', 'picking', "TEXT NOT NULL DEFAULT ''"], ['sales_docs', 'book_id', "TEXT NOT NULL DEFAULT ''"], ['sales_docs', 'rev', 'INTEGER NOT NULL DEFAULT 1'], ['receipts', 'shift_id', 'TEXT']]) {
    if (!all(`PRAGMA table_info(${table})`).some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }

  const customerOf = (order) => `(SELECT customer_id FROM sales_docs WHERE id=${order})`;
  const onChange = (table, events, order, customer, when = '') => events.map((e) => { const row = e === 'DELETE' ? 'OLD' : 'NEW'; const key = `books_${table}_${e.slice(0, 6).toLowerCase()}`;
    return `DROP TRIGGER IF EXISTS ${key}; CREATE TRIGGER ${key} AFTER ${e} ON ${table} ${when.replaceAll('ROW', row)} BEGIN INSERT INTO book_changes(order_id,customer_id) VALUES (${order.replaceAll('ROW', row)}, ${customer.replaceAll('ROW', row)}); END;`; }).join('\n');
  db.exec([
    onChange('sales_docs', ['INSERT', 'UPDATE', 'DELETE'], 'ROW.id', 'ROW.customer_id', "WHEN ROW.kind='order'"),
    onChange('sales_lines', ['INSERT', 'DELETE'], 'ROW.doc_id', customerOf('ROW.doc_id')),
    onChange('order_issues', ['INSERT', 'DELETE'], 'ROW.order_id', customerOf('ROW.order_id')),
    onChange('sales_returns', ['INSERT', 'UPDATE', 'DELETE'], 'ROW.order_id', customerOf('ROW.order_id')),
    onChange('receipts', ['INSERT', 'UPDATE', 'DELETE'], 'NULL', 'ROW.customer_id'),
    onChange('customers', ['INSERT', 'UPDATE', 'DELETE'], 'NULL', 'ROW.id'),
    onChange('documents', ['UPDATE'], '(SELECT order_id FROM order_issues WHERE document_id=ROW.id)', 'NULL', 'WHEN EXISTS (SELECT 1 FROM order_issues WHERE document_id=ROW.id)'),
  ].join('\n'));

  // ---------- helpers ----------
  const now = () => new Date().toISOString();
  const offset = (config.utcOffsetMinutes ?? 420) * 60000;
  const dayKey = (iso) => new Date(Date.parse(iso) + offset).toISOString().slice(0, 10); // business-local calendar day
  const today = () => dayKey(now());
  const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const parseTime = (v) => v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : now();
  const parseDay = (v) => /^\d{4}-\d\d-\d\d$/.test(v ?? '') && !Number.isNaN(Date.parse(v)) ? v : '';
  const groupOf = (id) => (config.customerGroups ?? []).find((g) => g.id === id);

  function str(data, key, { max = 200, required = false, label = key } = {}) {
    const value = data[key] ?? '';
    if (typeof value !== 'string' || value.length > max) throw bad(`${label}: tối đa ${max} ký tự.`);
    if (required && !value.trim()) throw bad(`Nhập ${label}.`);
    return value.trim();
  }
  function int(value, label, max = 1e13) {
    const n = Number(value ?? 0);
    if (!Number.isFinite(n) || n < 0 || n > max) throw bad(`${label} không hợp lệ.`);
    return Math.round(n);
  }
  function qty(value, label) {
    const n = roundQty(Number(value));
    if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw bad(`${label}: số lượng không hợp lệ.`);
    return n;
  }
  const pick = (value, list) => (list ?? []).includes(value) ? value : '';
  // A list in the settings may have changed since the document was written: what it already says stays valid.
  const pickOr = (value, list, before) => value && value === before ? value : pick(value, list);
  function nextNumber(table, column, key) {
    const prefix = config.numbering?.[key] ?? key.slice(0, 2).toUpperCase();
    return prefix + String(kho.nextSerial(table, column, prefix)).padStart(table === 'customers' ? 4 : 6, '0');
  }

  // ---------- derived state: delivery progress, payments, debt ----------
  // One pass over the books (optionally of one customer). Rules:
  // - Debt arises when goods leave the warehouse, in proportion to the value delivered (discount, VAT and fee included).
  // - Money collected for an order stays on that order. Everything else (general receipts, money of cancelled orders,
  //   overpayment) forms a pool that settles the opening balance first, then the oldest delivered orders.
  // - Returned goods lower what the order is worth; money above that new value flows into the same pool.
  // The result is kept in memory and only what changed is worked out again. Triggers write every change to book_changes,
  // so cancelling a stock issue in Kho, or another process on the same file, is noticed as well.
  const COD_LEFT = "h.status NOT IN ('returned','cancelled') AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.id=h.receipt_id AND r.cancelled=0)";
  function loadOrders(filter = '', ...args) {
    const lines = groupBy(all(`SELECT l.doc_id, l.item_id, l.qty, l.amount FROM sales_lines l JOIN sales_docs s ON s.id=l.doc_id WHERE s.kind='order'${filter}`, ...args), 'doc_id');
    const issued = groupBy(all(`SELECT oi.order_id, d.id, d.number, d.occurred_at, d.warehouse_id, dl.item_id, dl.qty, dl.unit_cost
      FROM sales_docs s JOIN order_issues oi ON oi.order_id=s.id JOIN documents d ON d.id=oi.document_id JOIN document_lines dl ON dl.document_id=d.id
      WHERE d.status='completed'${filter} ORDER BY d.occurred_at, d.number`, ...args), 'order_id');
    const returns = groupBy(all(`SELECT r.* FROM sales_returns r JOIN sales_docs s ON s.id=r.order_id WHERE r.cancelled=0${filter} ORDER BY r.occurred_at, r.number`, ...args), 'order_id');
    const returnLines = groupBy(all(`SELECT rl.*, r.order_id FROM sales_return_lines rl JOIN sales_returns r ON r.id=rl.return_id JOIN sales_docs s ON s.id=r.order_id WHERE r.cancelled=0${filter}`, ...args), 'order_id');
    const orders = new Map();
    for (const o of all(`SELECT s.id,s.number,s.customer_id,s.warehouse_id,s.status,s.occurred_at,s.term_days,s.tax,s.fee,s.total FROM sales_docs s WHERE s.kind='order'${filter}`, ...args)) {
      const own = lines.get(o.id) ?? [];
      const byAmount = own.some((l) => l.amount > 0);
      const weight = new Map(own.map((l) => [l.item_id, (byAmount ? l.amount : l.qty) / l.qty]));
      const all_ = sum(own, (l) => byAmount ? l.amount : l.qty);
      const delivered = new Map(own.map((l) => [l.item_id, 0]));
      let done = 0; let billed = 0; let earned = 0;
      const deliveries = [...groupBy(issued.get(o.id) ?? [], 'id').values()].map((rows) => {
        for (const r of rows) { delivered.set(r.item_id, roundQty((delivered.get(r.item_id) ?? 0) + r.qty)); done += r.qty * (weight.get(r.item_id) ?? 0); }
        const full = own.every((l) => delivered.get(l.item_id) >= l.qty);
        const part = full ? 1 : Math.min(1, done / all_);
        const amount = Math.round(o.total * part) - billed; const revenue = Math.round((o.total - o.tax) * part) - earned;
        billed += amount; earned += revenue;
        return { id: rows[0].id, number: rows[0].number, occurred_at: rows[0].occurred_at, warehouse_id: rows[0].warehouse_id, qty: sum(rows, (r) => r.qty), amount, revenue, cost: Math.round(sum(rows, (r) => r.qty * r.unit_cost)) };
      });
      const complete = own.length > 0 && own.every((l) => delivered.get(l.item_id) >= l.qty);
      const back = (returnLines.get(o.id) ?? []); const returned = new Map(own.map((l) => [l.item_id, 0])); const costOf = new Map();
      for (const l of back) returned.set(l.item_id, roundQty((returned.get(l.item_id) ?? 0) + l.qty));
      for (const [item, rows] of groupBy(issued.get(o.id) ?? [], 'item_id')) costOf.set(item, Math.round(sum(rows, (r) => r.qty * r.unit_cost) / sum(rows, (r) => r.qty)));
      const own_returns = (returns.get(o.id) ?? []).map((r) => ({ ...r, revenue: r.goods - r.tax - r.deduction, cost: Math.round(sum(back.filter((l) => l.return_id === r.id), (l) => l.qty * l.unit_cost)) }));
      const returned_total = sum(own_returns, (r) => r.total);
      orders.set(o.id, { ...o, delivered, deliveries, billed: billed - returned_total, net: o.total - returned_total, returned, returns: own_returns, returned_total, weight, weight_all: all_, costOf,
        revenue: earned - sum(own_returns, (r) => r.revenue), cost: sum(deliveries, (d) => d.cost) - sum(own_returns, (r) => r.cost), paid: 0, outstanding: 0, late_days: 0,
        left: o.status === 'confirmed' ? own.map((l) => [l.item_id, roundQty(l.qty - delivered.get(l.item_id))]).filter(([, n]) => n > 0) : [],
        stage: o.status === 'confirmed' ? (complete ? 'delivered' : deliveries.length ? 'partial' : 'confirmed') : o.status,
        due: deliveries.length ? addDays(dayKey(deliveries[0].occurred_at), o.term_days) : '' });
    }
    return orders;
  }
  // Spreads the money of one customer over their orders; `raw` orders are copied, not changed.
  function settle(c, raw, money, cod, day) {
    const own = raw.map((o) => ({ ...o })); const orders = new Map(own.map((o) => [o.id, o]));
    let pool = 0;
    for (const r of money) {
      const order = r.order_id && r.kind === 'collect' ? orders.get(r.order_id) : null;
      if (!order || order.status === 'cancelled') { pool += r.kind === 'collect' ? r.amount : -r.amount; continue; }
      const keep = Math.max(0, Math.min(r.amount, order.net - order.paid));
      order.paid += keep; pool += r.amount - keep;
    }
    for (const o of own) o.direct = o.paid; // money given for this very order
    let opening = c.opening_receivable;
    if (pool < 0) { opening -= pool; pool = 0; }
    const use0 = Math.min(pool, opening); opening -= use0; pool -= use0;
    const owing = own.filter((o) => o.billed > 0).sort((a, b) => a.deliveries[0].occurred_at.localeCompare(b.deliveries[0].occurred_at));
    const aging = { opening, current: 0, d30: 0, d60: 0, over: 0 };
    for (const o of owing) {
      const held = cod.get(o.id) ?? 0; // cash a carrier is still to hand over is not settled from the pool, or it would be collected twice
      const use = Math.min(pool, Math.max(0, o.billed - o.paid - held));
      o.paid += use; pool -= use;
      o.outstanding = Math.max(0, o.billed - o.paid);
      o.late_days = o.outstanding > held ? Math.max(0, daysBetween(o.due, day)) : 0;
      aging[!o.late_days ? 'current' : o.late_days <= 30 ? 'd30' : o.late_days <= 60 ? 'd60' : 'over'] += o.outstanding;
    }
    const billed = sum(own, (o) => o.billed); let last = null;
    for (const r of [...own, ...money]) if (!last || r.occurred_at > last) last = r.occurred_at;
    return { orders, account: {
      receivable: c.opening_receivable + billed - sum(money, (r) => r.kind === 'collect' ? r.amount : -r.amount),
      credit: pool, deposits: sum(own, (o) => Math.max(0, o.paid - o.billed)), aging,
      overdue: aging.d30 + aging.d60 + aging.over, late_days: own.reduce((m, o) => Math.max(m, o.late_days), 0),
      billed, order_count: own.filter((o) => o.status === 'confirmed').length, last_activity: last } };
  }
  const settleOne = (id, raw, day) => { const c = one('SELECT id, opening_receivable FROM customers WHERE id=?', id);
    return c && settle(c, raw, all('SELECT order_id,kind,amount,occurred_at FROM receipts WHERE customer_id=? AND cancelled=0', id),
      new Map(all(`SELECT h.order_id, sum(h.cod) AS cod FROM shipments h JOIN sales_docs s ON s.id=h.order_id WHERE s.customer_id=? AND ${COD_LEFT} GROUP BY h.order_id`, id).map((h) => [h.order_id, h.cod])), day); };
  let kept = null; // { cursor, day, raw, of: customer -> Set(order id), orders, accounts }
  const place = (state, o) => { state.raw.set(o.id, o); if (!state.of.has(o.customer_id)) state.of.set(o.customer_id, new Set()); state.of.get(o.customer_id).add(o.id); };
  function store(state, customer, result) { for (const [id, o] of result.orders) state.orders.set(id, o); state.accounts.set(customer, result.account); }
  function rebuild(day) {
    const state = { cursor: one('SELECT coalesce(max(id),0) AS id FROM book_changes').id, day, raw: new Map(), of: new Map(), orders: new Map(), accounts: new Map() };
    for (const o of loadOrders().values()) place(state, o);
    const money = groupBy(all('SELECT customer_id,order_id,kind,amount,occurred_at FROM receipts WHERE cancelled=0'), 'customer_id');
    const cod = new Map(all(`SELECT h.order_id, sum(h.cod) AS cod FROM shipments h WHERE ${COD_LEFT} GROUP BY h.order_id`).map((h) => [h.order_id, h.cod]));
    for (const c of all('SELECT id, opening_receivable FROM customers')) store(state, c.id, settle(c, [...(state.of.get(c.id) ?? [])].map((id) => state.raw.get(id)), money.get(c.id) ?? [], cod, day));
    return state;
  }
  const changesAfter = (cursor) => all('SELECT id, order_id, customer_id FROM book_changes WHERE id>? ORDER BY id', cursor);
  function books(customerId) {
    const day = today();
    if (kho.inTx()) { // uncommitted numbers are worked out for this customer only and never kept
      const orders = new Set(kept ? changesAfter(kept.cursor).map((c) => c.order_id).filter(Boolean) : []);
      if (!customerId || !kept) { const state = rebuild(day); return customerId ? view(state, customerId) : state; }
      const raw = new Map([...(kept.of.get(customerId) ?? [])].map((id) => [id, kept.raw.get(id)]));
      for (const id of orders) { raw.delete(id); const o = loadOrders(' AND s.id=?', id).get(id); if (o?.customer_id === customerId) raw.set(id, o); }
      const r = settleOne(customerId, [...raw.values()], day); if (!r) return { orders: new Map(), accounts: new Map() };
      return { orders: r.orders, accounts: new Map([[customerId, r.account]]) };
    }
    const changes = kept ? changesAfter(kept.cursor) : [];
    if (!kept || kept.day !== day || changes.length > 400 || (changes.length && changes[0].id > kept.cursor + 1)) kept = rebuild(day);
    else if (changes.length) {
      const customers = new Set(changes.map((c) => c.customer_id).filter(Boolean));
      for (const id of new Set(changes.map((c) => c.order_id).filter(Boolean))) {
        const old = kept.raw.get(id); if (old) { kept.of.get(old.customer_id).delete(id); kept.raw.delete(id); kept.orders.delete(id); customers.add(old.customer_id); }
        const o = loadOrders(' AND s.id=?', id).get(id); if (o) { place(kept, o); customers.add(o.customer_id); }
      }
      for (const id of customers) { const r = settleOne(id, [...(kept.of.get(id) ?? [])].map((x) => kept.raw.get(x)), day); if (r) store(kept, id, r); else kept.accounts.delete(id); }
      kept.cursor = changes.at(-1).id;
      if (kept.cursor % 50 === 0) run('DELETE FROM book_changes WHERE id<?', kept.cursor - 5000);
    }
    return customerId ? view(kept, customerId) : kept;
  }
  const view = (state, id) => ({ orders: new Map([...(state.of.get(id) ?? [])].map((x) => [x, state.orders.get(x)])), accounts: new Map([[id, state.accounts.get(id)]]) });

  // ---------- customers ----------
  function customerRows(b = books(), where = '', ...args) {
    return all(`SELECT * FROM customers ${where} ORDER BY code`, ...args).map((c) => ({ ...c, active: Boolean(c.active), group: groupOf(c.group_id)?.label ?? '', ...b.accounts.get(c.id) }));
  }
  function saveCustomer(data, id) {
    const existing = id ? one('SELECT code FROM customers WHERE id=?', id) : null;
    if (id && !existing) throw missing();
    const label = config.labels.customer.toLowerCase();
    const name = str(data, 'name', { required: true, label: 'tên ' + label });
    const code = str(data, 'code', { max: 40 }) || existing?.code || nextNumber('customers', 'code', 'customer');
    const values = [code, name, str(data, 'contact', { max: 120 }), str(data, 'phone', { max: 60 }), str(data, 'email', { max: 160 }), str(data, 'tax_code', { max: 40 }),
      str(data, 'address', { max: 300 }), groupOf(data.group_id) ? data.group_id : '', str(data, 'note', { max: 1000 }), int(data.opening_receivable, 'Nợ đầu kỳ'),
      int(data.credit_limit, 'Hạn mức nợ'), int(data.term_days, 'Số ngày được nợ', 3650), data.active === false ? 0 : 1];
    if (one('SELECT 1 FROM customers WHERE code=? AND id<>?', code, id ?? '')) throw bad(`Mã ${code} đã tồn tại.`);
    if (id) {
      run('UPDATE customers SET code=?,name=?,contact=?,phone=?,email=?,tax_code=?,address=?,group_id=?,note=?,opening_receivable=?,credit_limit=?,term_days=?,active=? WHERE id=?', ...values, id);
      return id;
    }
    const newId = crypto.randomUUID();
    run('INSERT INTO customers(code,name,contact,phone,email,tax_code,address,group_id,note,opening_receivable,credit_limit,term_days,active,id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...values, newId, now());
    return newId;
  }
  function getCustomer(id) {
    const b = books(id);
    const c = customerRows(b, 'WHERE id=?', id)[0];
    if (!c) throw missing();
    c.orders = listDocs('order', new URLSearchParams({ customer: id }), b).rows;
    c.quotes = listDocs('quote', new URLSearchParams({ customer: id }), b).rows;
    c.receipts = listReceipts(new URLSearchParams({ customer: id })).rows;
    // statement: every movement of the receivable with its running balance
    const money = all('SELECT r.id, r.occurred_at, r.number, r.kind, r.note, r.amount, s.number AS order_number FROM receipts r LEFT JOIN sales_docs s ON s.id=r.order_id WHERE r.customer_id=? AND r.cancelled=0', id); // all of them, the list above is one page
    const moves = [
      ...[...b.orders.values()].flatMap((o) => o.deliveries.map((d) => ({ at: d.occurred_at, number: d.number, kind: 'delivery', order_id: o.id, order_number: o.number, amount: d.amount }))),
      ...[...b.orders.values()].flatMap((o) => o.returns.map((r) => ({ at: r.occurred_at, number: r.number, kind: 'return', id: r.id, order_id: o.id, order_number: o.number, amount: -r.total }))),
      ...money.map((r) => ({ at: r.occurred_at, number: r.number, kind: r.kind, id: r.id, order_number: r.order_number, note: r.note, amount: r.kind === 'collect' ? -r.amount : r.amount })),
    ].sort((x, y) => x.at.localeCompare(y.at) || MOVE_ORDER[x.kind] - MOVE_ORDER[y.kind] || x.number.localeCompare(y.number));
    let balance = c.opening_receivable;
    c.statement = moves.map((m) => ({ ...m, balance: balance += m.amount })).reverse();
    return c;
  }

  // ---------- quotes & orders ----------
  const quoteStage = (d) => ['draft', 'sent'].includes(d.status) && d.valid_until && d.valid_until < today() ? 'expired' : d.status;
  // What a list needs to count, filter and colour an order, straight from the books in memory.
  const facts = (d, o) => d.kind === 'quote' ? { stage: quoteStage(d), payment: '', late_days: 0, returned: '' } : { stage: o.stage, late_days: o.late_days ?? 0,
    returned: !o.returns.length ? '' : [...o.delivered].every(([item, n]) => o.returned.get(item) >= n) ? 'all' : 'part',
    payment: o.status === 'cancelled' ? '' : o.paid >= o.net ? 'paid' : o.paid > 0 ? 'partial' : 'unpaid' };
  function decorate(d, b) {
    const o = b?.orders.get(d.id); if (d.kind === 'quote') return { ...d, stage: quoteStage(d) };
    return { ...d, ...facts(d, o), billed: o.billed, paid: o.paid, outstanding: o.outstanding, due: o.due,
      remaining: d.status === 'cancelled' ? 0 : Math.max(0, o.net - o.paid), revenue: o.revenue, cost: o.cost, returned_total: o.returned_total, net: o.net };
  }
  const page = (params) => params.get('all') ? [0, Infinity] : [Math.max(0, Number(params.get('offset')) || 0), Math.min(2000, Number(params.get('limit')) || 500)];
  const customerText = () => new Map(all('SELECT id,name,code,phone FROM customers').map((c) => [c.id, normalize(`${c.name} ${c.code} ${c.phone} ${c.phone.replace(/\s/g, '')}`)]));
  // Two steps: a narrow pass over everything for counts and filters, then the full rows of the page that is shown.
  function listDocs(kind, params, b) {
    const where = ['s.kind=?']; const args = [kind];
    for (const [key, column] of [['customer', 'customer_id'], ['warehouse', 'warehouse_id'], ['salesperson', 'salesperson'], ['channel', 'channel']]) {
      if (params.get(key)) { where.push(`s.${column}=?`); args.push(params.get(key)); }
    }
    if (params.get('from')) { where.push('s.occurred_at>=?'); args.push(params.get('from')); }
    if (params.get('to')) { where.push('s.occurred_at<?'); args.push(params.get('to')); }
    if (kind === 'order') b ??= books(params.get('customer') || undefined);
    let rows = all(`SELECT s.id, s.kind, s.number, s.customer_id, s.status, s.valid_until, s.total, s.note FROM sales_docs s WHERE ${where.join(' AND ')} ORDER BY s.occurred_at DESC, s.number DESC`, ...args);
    const q = normalize(params.get('q')?.trim());
    if (q) { const names = customerText(); rows = rows.filter((d) => normalize(d.number + ' ' + d.note).includes(q) || names.get(d.customer_id).includes(q)); }
    for (const d of rows) { d.o = b?.orders.get(d.id); const f = facts(d, d.o); d.stage = f.stage; d.payment = f.payment; d.late_days = f.late_days; d.returned = f.returned; }
    const pay = params.get('payment');
    if (pay) rows = rows.filter((d) => pay === 'late' ? d.late_days > 0 : d.payment === pay);
    const stages = rows.reduce((m, d) => { m[d.stage] = (m[d.stage] ?? 0) + 1; if (d.returned) m.returned += 1; return m; }, { all: rows.length, returned: 0 }); // counts for the tabs
    const stage = params.get('stage');
    if (stage) rows = rows.filter((d) => stage === 'open' ? ['confirmed', 'partial'].includes(d.stage) : stage === 'returned' ? d.returned : stage === 'returnable' ? d.o.billed + d.o.returned_total > 0 && d.returned !== 'all' : d.stage === stage);
    const live = rows.filter((d) => !['cancelled', 'rejected', 'draft'].includes(d.stage));
    const [offset, limit] = page(params); const shown = rows.slice(offset, offset + limit).map((d) => d.id);
    return { stages, count: rows.length, total: sum(live, (d) => d.o?.net ?? d.total), outstanding: sum(live, (d) => d.o?.outstanding ?? 0), rows: withGoods(fullDocs(shown, b), 'sales_lines', 'doc_id') };
  }
  // The first goods of each document, so a list can say what was sold.
  function withGoods(rows, table, key) {
    const images = extras.images(); const out = new Map();
    for (const l of all(`SELECT l.${key} AS doc, i.id, i.name FROM ${table} l JOIN items i ON i.id=l.item_id WHERE l.${key} IN (SELECT value FROM json_each(?)) ORDER BY l.id`, JSON.stringify(rows.map((r) => r.id)))) {
      const list = out.get(l.doc) ?? out.set(l.doc, { goods: [], n: 0 }).get(l.doc); list.n += 1; if (list.goods.length < 3) list.goods.push({ name: l.name, image: images[l.id] ?? '' });
    }
    for (const r of rows) { r.goods = out.get(r.id)?.goods ?? []; r.line_count = out.get(r.id)?.n ?? 0; }
    return rows;
  }
  function fullDocs(ids, b) {
    const full = new Map(all(`SELECT s.*, c.name AS customer_name, c.code AS customer_code, c.phone AS customer_phone, w.name AS warehouse_name,
        (SELECT count(*) FROM sales_lines l WHERE l.doc_id=s.id) AS line_count
      FROM sales_docs s JOIN customers c ON c.id=s.customer_id LEFT JOIN warehouses w ON w.id=s.warehouse_id
      WHERE s.id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids)).map((d) => [d.id, d]));
    return ids.map((id) => decorate(full.get(id), b));
  }

  function reservedMap() {
    // goods promised by confirmed orders but not delivered yet: "item|warehouse" -> qty
    const out = new Map();
    for (const o of books().orders.values()) for (const [item, left] of o.left) for (const key of [`${item}|${o.warehouse_id}`, `${item}|`]) out.set(key, roundQty((out.get(key) ?? 0) + left));
    return out;
  }
  function sellable(params) {
    const reserved = reservedMap(); const wh = params.get('warehouse') ?? '';
    const images = extras.images(); const barcodes = new Map(all('SELECT id,barcode FROM items').map((i) => [i.id, i.barcode]));
    const sold = new Map(all("SELECT dl.item_id, sum(dl.qty) AS n FROM documents d JOIN order_issues oi ON oi.document_id=d.id JOIN document_lines dl ON dl.document_id=d.id WHERE d.type='issue' AND d.status='completed' AND d.occurred_at>=? GROUP BY dl.item_id", new Date(Date.now() - 30 * 864e5).toISOString()).map((r) => [r.item_id, r.n]));
    return kho.stock(params).map((r) => { const held = reserved.get(`${r.id}|${wh}`) ?? 0; return { ...r, barcode: barcodes.get(r.id), image: images[r.id] ?? '', sold: sold.get(r.id) ?? 0, reserved: held, available: roundQty(r.qty - held) }; });
  }

  const findDoc = (kind, id) => one('SELECT * FROM sales_docs WHERE id=? AND kind=?', id, kind) ?? (() => { throw missing(); })();
  function getDoc(kind, id) {
    const raw = findDoc(kind, id); const b = kind === 'order' ? books(raw.customer_id) : null;
    const doc = decorate(raw, b); const o = b?.orders.get(id);
    doc.customer = customerRows(b ?? books(raw.customer_id), 'WHERE id=?', raw.customer_id)[0];
    doc.warehouse_name = raw.warehouse_id ? one('SELECT name FROM warehouses WHERE id=?', raw.warehouse_id).name : '';
    const reserved = reservedMap(); const images = extras.images();
    doc.lines = all(`SELECT l.*, i.code, i.name, i.unit, i.cost, coalesce((SELECT qty FROM balances b WHERE b.item_id=l.item_id AND b.warehouse_id=?),0) AS stock
      FROM sales_lines l JOIN items i ON i.id=l.item_id WHERE l.doc_id=? ORDER BY l.id`, raw.warehouse_id, id).map((l) => {
      const delivered = o?.delivered.get(l.item_id) ?? 0;
      const mine = raw.status === 'confirmed' ? l.qty - delivered : 0; // do not count this order's own reservation against itself
      const returned = o?.returned.get(l.item_id) ?? 0;
      return { ...l, image: images[l.item_id] ?? '', returned, returnable: roundQty(delivered - returned), return_value: o ? (raw.total - raw.fee) * (o.weight.get(l.item_id) ?? 0) / (o.weight_all || 1) : 0, delivered, left: roundQty(l.qty - delivered), available: roundQty(l.stock - (reserved.get(`${l.item_id}|${raw.warehouse_id}`) ?? 0) + mine) };
    });
    if (kind === 'order') {
      doc.deliveries = o.deliveries.map((d) => ({ ...d, warehouse_name: one('SELECT name FROM warehouses WHERE id=?', d.warehouse_id).name }));
      doc.receipts = all('SELECT * FROM receipts WHERE order_id=? AND cancelled=0 ORDER BY occurred_at', id);
      doc.returns = o.returns.map((r) => ({ id: r.id, number: r.number, occurred_at: r.occurred_at, total: r.total, reason: r.reason }));
      doc.shipments = extras.listShipments(new URLSearchParams({ order: id })).rows;
      doc.quote = raw.quote_id ? one('SELECT id,number FROM sales_docs WHERE id=?', raw.quote_id) : null;
    } else doc.orders = all("SELECT id,number,status FROM sales_docs WHERE quote_id=? ORDER BY number", id);
    return doc;
  }

  function writeDoc(kind, data, id, source = null) {
    const existing = id ? findDoc(kind, id) : null; const before = existing ?? source;
    if (existing && !(existing.status === 'draft' || (kind === 'quote' && existing.status === 'sent'))) throw bad(kind === 'quote' ? 'Báo giá đã chốt, không sửa được.' : 'Chỉ sửa được đơn nháp.');
    if (existing && data.rev !== undefined && Number(data.rev) !== existing.rev) throw stale();
    const customer = one('SELECT id, active, term_days FROM customers WHERE id=?', data.customer_id);
    if (!customer) throw bad(`Chọn ${config.labels.customer.toLowerCase()}.`);
    if (!customer.active && existing?.customer_id !== customer.id) throw bad(`${config.labels.customer} đã ngừng giao dịch.`);
    const wh = one('SELECT id FROM warehouses WHERE id=? AND active=1', data.warehouse_id);
    if (!wh) throw bad('Chọn kho xuất hàng.');
    if (!Array.isArray(data.lines) || !data.lines.length) throw bad('Thêm ít nhất một dòng hàng.');
    if (data.lines.length > 500) throw bad('Tối đa 500 dòng.');
    const seen = new Set();
    const lines = data.lines.map((l, i) => {
      const item = one('SELECT id,code FROM items WHERE id=?', l?.item_id);
      if (!item) throw bad(`Dòng ${i + 1}: hàng không tồn tại.`);
      if (seen.has(item.id)) throw bad(`${item.code} bị lặp, gộp thành một dòng.`);
      seen.add(item.id);
      const n = qty(l.qty, item.code); const price = int(l.unit_price, `${item.code} đơn giá`);
      const pct = Number(l.discount_pct ?? 0);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw bad(`${item.code}: chiết khấu từ 0 đến 100%.`);
      return { item_id: item.id, qty: n, unit_price: price, pct, note: str(l, 'note', { max: 300, label: 'Ghi chú dòng' }), amount: Math.round(n * price * (1 - pct / 100)) };
    });
    const subtotal = sum(lines, (l) => l.amount);
    const discount = int(data.discount, 'Giảm giá');
    if (discount > subtotal) throw bad('Giảm giá lớn hơn tiền hàng.');
    const taxRate = Number(data.tax_rate ?? 0);
    if (!(config.taxRates ?? [0]).includes(taxRate)) throw bad('Thuế suất không hợp lệ.');
    const tax = Math.round((subtotal - discount) * taxRate / 100); const fee = int(data.fee, config.labels.fee);
    const occurredAt = parseTime(data.occurred_at);
    const values = [customer.id, wh.id, pickOr(data.salesperson, config.salespeople, before?.salesperson), pickOr(data.channel, config.channels, before?.channel), str(data, 'address', { max: 300, label: 'Địa chỉ giao' }),
      str(data, 'note', { max: 1000, label: 'Ghi chú' }), occurredAt, kind === 'quote' ? parseDay(data.valid_until) || addDays(dayKey(occurredAt), config.quoteValidDays ?? 7) : '',
      kind === 'order' ? parseDay(data.expected_at) : '', data.term_days === undefined || data.term_days === '' ? customer.term_days : int(data.term_days, 'Số ngày được nợ', 3650),
      subtotal, discount, taxRate, tax, fee, subtotal - discount + tax + fee, str(data, 'book_id', { max: 60 })];
    const docId = id ?? crypto.randomUUID();
    if (existing) {
      run('UPDATE sales_docs SET customer_id=?,warehouse_id=?,salesperson=?,channel=?,address=?,note=?,occurred_at=?,valid_until=?,expected_at=?,term_days=?,subtotal=?,discount=?,tax_rate=?,tax=?,fee=?,total=?,book_id=?,rev=rev+1 WHERE id=?', ...values, docId);
      if (existing.customer_id !== customer.id && one('SELECT 1 FROM receipts WHERE order_id=? AND cancelled=0', docId)) throw bad('Đơn đã thu tiền, không đổi được khách.');
      run('DELETE FROM sales_lines WHERE doc_id=?', docId);
    } else {
      run('INSERT INTO sales_docs(customer_id,warehouse_id,salesperson,channel,address,note,occurred_at,valid_until,expected_at,term_days,subtotal,discount,tax_rate,tax,fee,total,book_id,id,kind,number,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        ...values, docId, kind, nextNumber('sales_docs', 'number', kind), 'draft', now());
    }
    for (const l of lines) run('INSERT INTO sales_lines(doc_id,item_id,qty,unit_price,discount_pct,amount,note) VALUES (?,?,?,?,?,?,?)', docId, l.item_id, l.qty, l.unit_price, l.pct, l.amount, l.note);
    return docId;
  }
  const setStatus = (id, status, reason = '') => run('UPDATE sales_docs SET status=?, reason=?, closed_at=?, rev=rev+1 WHERE id=?', status, reason, ['cancelled', 'rejected', 'accepted'].includes(status) ? now() : null, id);

  function confirmOrder(id) {
    if (findDoc('order', id).status !== 'draft') throw bad('Đơn đã được xử lý.');
    setStatus(id, 'confirmed');
  }

  // Posts a Kho issue document for (part of) the order.
  function deliver(id, data = {}) {
    const order = findDoc('order', id);
    if (order.status !== 'confirmed') throw bad('Xác nhận đơn trước khi xuất kho.');
    const state = books(order.customer_id).orders.get(id);
    const lines = all('SELECT l.item_id, l.qty, i.code FROM sales_lines l JOIN items i ON i.id=l.item_id WHERE l.doc_id=? ORDER BY l.id', id);
    const left = new Map(lines.map((l) => [l.item_id, roundQty(l.qty - state.delivered.get(l.item_id))]));
    let wanted;
    if (Array.isArray(data.lines)) {
      const merged = new Map();
      for (const l of data.lines) {
        const line = lines.find((x) => x.item_id === l?.item_id);
        if (!line) throw bad('Hàng không có trong đơn.');
        if (Number(l.qty) === 0) continue;
        if (merged.has(line.item_id)) throw bad(`${line.code} bị lặp.`);
        const n = qty(l.qty, line.code);
        if (n > left.get(line.item_id)) throw bad(`${line.code}: chỉ còn ${left.get(line.item_id)} chưa xuất.`);
        merged.set(line.item_id, n);
      }
      wanted = [...merged];
    } else wanted = [...left].filter(([, n]) => n > 0);
    if (!wanted.length) throw bad('Không còn hàng để xuất.');
    const customer = one('SELECT name FROM customers WHERE id=?', order.customer_id);
    const docId = kho.writeDocument({ type: 'issue', warehouse_id: data.warehouse_id || order.warehouse_id, reason: config.saleIssueReason ?? 'sale',
      ref: order.number, note: data.note ? str(data, 'note', { max: 1000 }) : `Giao ${customer.name}`, occurred_at: data.occurred_at, lines: wanted.map(([item_id, n]) => ({ item_id, qty: n })) });
    kho.completeDocument(docId);
    run('INSERT INTO order_issues(document_id,order_id) VALUES (?,?)', docId, id);
    return docId;
  }
  // Checked after a delivery and after the money that was handed over with it.
  function checkLimit(customerId) {
    const customer = one('SELECT name, credit_limit FROM customers WHERE id=?', customerId);
    if (config.creditLimit !== 'block' || !(customer.credit_limit > 0)) return;
    const { receivable } = books(customerId).accounts.get(customerId);
    if (receivable > customer.credit_limit) throw bad(`Vượt hạn mức nợ: ${customer.name} sẽ nợ ${receivable.toLocaleString('vi-VN')}, hạn mức ${customer.credit_limit.toLocaleString('vi-VN')}.`);
  }

  function cancelOrder(id, reason = '') {
    const order = findDoc('order', id);
    if (order.status === 'cancelled') throw bad('Đơn đã hủy.');
    noReturns(id);
    for (const d of all("SELECT d.id FROM order_issues oi JOIN documents d ON d.id=oi.document_id WHERE oi.order_id=? AND d.status='completed'", id)) kho.cancelDocument(d.id);
    run("UPDATE shipments SET status='cancelled' WHERE order_id=? AND status NOT IN ('returned','cancelled')", id);
    setStatus(id, 'cancelled', reason);
  }
  function noReturns(orderId) {
    const r = one('SELECT number FROM sales_returns WHERE order_id=? AND cancelled=0', orderId);
    if (r) throw bad(`Đơn đã có phiếu trả hàng ${r.number}, hãy hủy phiếu trả trước.`);
  }

  // Create/update + optional next steps in one transaction, so "confirm, deliver and collect" is all or nothing.
  function submitOrder(data, id) {
    // the till may take over a confirmed order that has not left the warehouse yet
    if (id && ['confirm', 'deliver'].includes(data.action) && findDoc('order', id).status === 'confirmed') {
      const { rev } = findDoc('order', id); reopen(id);
      if (data.rev !== undefined && Number(data.rev) !== rev) throw stale();
      data = { ...data, rev: undefined };
    }
    const orderId = writeDoc('order', data, id);
    if (['confirm', 'deliver'].includes(data.action)) confirmOrder(orderId);
    const at = data.delivered_at || data.occurred_at; // the till can finish an older order today
    if (data.action === 'deliver') deliver(orderId, { occurred_at: at });
    for (const pay of [data.pay ?? []].flat().filter((p) => Number(p?.amount) > 0)) { // one receipt per way of paying
      if (!['confirm', 'deliver'].includes(data.action)) throw bad('Xác nhận đơn trước khi thu tiền.');
      writeReceipt({ ...pay, kind: 'collect', customer_id: data.customer_id, order_id: orderId, return_id: null, occurred_at: at });
    }
    if (data.action === 'deliver') checkLimit(data.customer_id);
    if (data.ship) extras.writeShipment({ ...data.ship, order_id: orderId });
    return orderId;
  }
  function reopen(id) {
    if (findDoc('order', id).status !== 'confirmed') throw bad('Chỉ mở lại được đơn đã xác nhận.');
    if (one("SELECT 1 FROM order_issues oi JOIN documents d ON d.id=oi.document_id WHERE oi.order_id=? AND d.status='completed'", id)) throw bad('Đơn đã xuất kho, hãy hủy phiếu xuất trước.');
    setStatus(id, 'draft'); run("UPDATE sales_docs SET picking='' WHERE id=?", id);
  }

  // ---------- customer returns ----------
  // Goods come back into stock at the cost they left with. Their value (after discounts, VAT included, delivery fee excluded)
  // first lowers what is still unpaid on that order; the rest is refunded now or later.
  // `undelivered`: the parcel never reached the customer, so once everything is back the delivery fee is not owed either.
  function writeReturn(data, undelivered = false) {
    const order = findDoc('order', data.order_id); const o = books(order.customer_id).orders.get(order.id);
    if (order.status !== 'confirmed' || !o.deliveries.length) throw bad('Chỉ nhận trả hàng của đơn đã xuất kho.');
    const wh = one('SELECT id FROM warehouses WHERE id=? AND active=1', data.warehouse_id || order.warehouse_id);
    if (!wh) throw bad('Chọn kho nhận hàng trả.');
    const reason = str(data, 'reason', { required: true, max: 300, label: 'lý do trả hàng' });
    if (!Array.isArray(data.lines)) throw bad('Chọn hàng khách trả.');
    const seen = new Set();
    const lines = data.lines.filter((l) => Number(l?.qty) !== 0).map((l) => {
      const item = one('SELECT id,code FROM items WHERE id=?', l.item_id);
      if (!item || !o.delivered.has(item.id)) throw bad('Hàng không có trong đơn.');
      if (seen.has(item.id)) throw bad(`${item.code} bị lặp.`); seen.add(item.id);
      const n = qty(l.qty, item.code); const left = roundQty(o.delivered.get(item.id) - o.returned.get(item.id));
      if (n > left) throw bad(`${item.code}: chỉ còn ${left} có thể trả.`);
      return { item_id: item.id, qty: n };
    });
    if (!lines.length) throw bad('Chọn hàng khách trả.');
    // Cumulative share, so that several partial returns add up exactly to the whole order.
    const after = new Map(o.returned); for (const l of lines) after.set(l.item_id, roundQty(after.get(l.item_id) + l.qty));
    const whole = all('SELECT item_id,qty FROM sales_lines WHERE doc_id=?', order.id).every((l) => after.get(l.item_id) >= l.qty);
    const share = whole ? 1 : Math.min(1, sum([...after], ([item, n]) => n * o.weight.get(item)) / o.weight_all);
    const goods = Math.max(0, Math.round((order.total - (undelivered && whole ? 0 : order.fee)) * share) - sum(o.returns, (r) => r.goods));
    const tax = Math.max(0, Math.round(order.tax * share) - sum(o.returns, (r) => r.tax));
    const deduction = int(data.deduction, 'Khấu trừ');
    if (deduction > goods) throw bad('Khấu trừ lớn hơn giá trị hàng trả.');
    if (deduction && !str(data, 'deduction_note', { max: 300 })) throw bad('Nhập lý do khấu trừ.');
    const total = goods - deduction; const at = parseTime(data.occurred_at); const id = crypto.randomUUID();
    run('INSERT INTO sales_returns(id,number,order_id,warehouse_id,reason,note,goods,tax,deduction,deduction_note,total,debt_offset,salesperson,occurred_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, nextNumber('sales_returns', 'number', 'return'), order.id, wh.id,
      reason, str(data, 'note', { max: 1000, label: 'Ghi chú' }), goods, tax, deduction, deduction ? str(data, 'deduction_note', { max: 300 }) : '', total, Math.min(total, Math.max(0, o.net - o.paid)), pick(data.salesperson, config.salespeople), at, now());
    let rest = goods; const value = sum(lines, (l) => l.qty * o.weight.get(l.item_id));
    lines.forEach((l, i) => {
      const amount = i === lines.length - 1 ? rest : Math.min(rest, value ? Math.round(goods * l.qty * o.weight.get(l.item_id) / value) : 0); rest -= amount;
      const cost = o.costOf.get(l.item_id);
      run('INSERT INTO sales_return_lines(return_id,item_id,qty,amount,unit_cost) VALUES (?,?,?,?,?)', id, l.item_id, l.qty, amount, cost);
      kho.receiveCost(l.item_id, l.qty, cost); moveReturn(id, l.item_id, wh.id, l.qty, cost, at);
    });
    const ret = one('SELECT * FROM sales_returns WHERE id=?', id);
    if (data.refund && ret.total > ret.debt_offset) writeReceipt({ kind: 'refund', customer_id: order.customer_id, return_id: id, amount: ret.total - ret.debt_offset, method: data.refund.method, note: `Hoàn tiền trả hàng ${ret.number}`, occurred_at: at }, true);
    return id;
  }
  function moveReturn(id, itemId, whId, delta, cost, at, reversal = 0) {
    kho.move(itemId, whId, delta, null, cost, at, reversal);
    run('INSERT INTO return_moves(ledger_id,return_id) VALUES (?,?)', one('SELECT max(id) AS id FROM ledger').id, id);
  }
  function cancelReturn(id) {
    const r = one('SELECT * FROM sales_returns WHERE id=?', id);
    if (!r) throw missing();
    if (r.cancelled) throw bad('Phiếu trả đã hủy.');
    if (one("SELECT 1 FROM shipments WHERE return_id=?", id)) throw bad('Phiếu trả này được lập từ vận đơn hoàn về, không hủy riêng được.');
    for (const l of all('SELECT * FROM sales_return_lines WHERE return_id=?', id)) { kho.unreceiveCost(l.item_id, l.qty, l.unit_cost); moveReturn(id, l.item_id, r.warehouse_id, -l.qty, l.unit_cost, now(), 1); }
    run('UPDATE receipts SET cancelled=1 WHERE return_id=?', id);
    run('UPDATE sales_returns SET cancelled=1 WHERE id=?', id);
  }
  // What the shop still owes the customer for a return. Later purchases may already have used it up.
  const pendingRefund = (r, account) => r.cancelled ? 0 : Math.max(0, Math.min(r.total - r.debt_offset - r.refunded, account?.credit ?? 0));
  const returnSelect = `SELECT r.*, s.number AS order_number, s.customer_id, c.name AS customer_name, c.code AS customer_code, c.phone AS customer_phone, w.name AS warehouse_name,
      coalesce((SELECT sum(amount) FROM receipts p WHERE p.return_id=r.id AND p.cancelled=0),0) AS refunded, (SELECT sum(qty) FROM sales_return_lines l WHERE l.return_id=r.id) AS qty
    FROM sales_returns r JOIN sales_docs s ON s.id=r.order_id JOIN customers c ON c.id=s.customer_id JOIN warehouses w ON w.id=r.warehouse_id`;
  function listReturns(params) {
    const where = ['1=1']; const args = [];
    for (const [key, column] of [['customer', 's.customer_id'], ['warehouse', 'r.warehouse_id'], ['reason', 'r.reason']]) if (params.get(key)) { where.push(`${column}=?`); args.push(params.get(key)); }
    if (params.get('from')) { where.push('r.occurred_at>=?'); args.push(params.get('from')); }
    if (params.get('to')) { where.push('r.occurred_at<?'); args.push(params.get('to')); }
    const { accounts } = books();
    let rows = all(`${returnSelect} WHERE ${where.join(' AND ')} ORDER BY r.occurred_at DESC, r.number DESC`, ...args).map((r) => ({ ...r, cancelled: Boolean(r.cancelled), pending: pendingRefund(r, accounts.get(r.customer_id)) }));
    const q = normalize(params.get('q')?.trim());
    if (q) rows = rows.filter((r) => normalize(`${r.number} ${r.order_number} ${r.customer_name} ${r.customer_phone} ${r.customer_phone.replace(/\s/g, '')} ${r.reason}`).includes(q));
    const state = params.get('state');
    if (state) rows = rows.filter((r) => state === 'pending' ? r.pending > 0 : state === 'cancelled' ? r.cancelled : !r.cancelled && !r.pending);
    const live = rows.filter((r) => !r.cancelled);
    const pending = sum([...groupBy(live, 'customer_id')], ([id, own]) => Math.min(sum(own, (r) => r.pending), accounts.get(id)?.credit ?? 0)); // several returns share one credit
    return { count: rows.length, total: sum(live, (r) => r.total), pending, rows: withGoods(rows.slice(0, 500), 'sales_return_lines', 'return_id') };
  }
  function getReturn(id) {
    const r = one(`${returnSelect} WHERE r.id=?`, id);
    if (!r) throw missing();
    const images = extras.images();
    return { ...r, cancelled: Boolean(r.cancelled), pending: pendingRefund(r, books(r.customer_id).accounts.get(r.customer_id)),
      lines: all('SELECT l.*, i.code, i.name, i.unit FROM sales_return_lines l JOIN items i ON i.id=l.item_id WHERE l.return_id=? ORDER BY l.id', id).map((l) => ({ ...l, image: images[l.item_id] ?? '' })),
      receipts: all('SELECT * FROM receipts WHERE return_id=? AND cancelled=0 ORDER BY occurred_at', id) };
  }

  function convertQuote(id) {
    const quote = findDoc('quote', id);
    if (!['draft', 'sent', 'accepted'].includes(quote.status)) throw bad('Báo giá đã đóng.');
    const open = one("SELECT number FROM sales_docs WHERE quote_id=? AND status<>'cancelled'", id);
    if (open) throw bad(`Báo giá đã chuyển thành đơn ${open.number}.`);
    const orderId = writeDoc('order', { ...quote, occurred_at: undefined, lines: all('SELECT item_id,qty,unit_price,discount_pct,note FROM sales_lines WHERE doc_id=? ORDER BY id', id) }, undefined, quote);
    run('UPDATE sales_docs SET quote_id=? WHERE id=?', id, orderId);
    setStatus(id, 'accepted');
    return orderId;
  }
  function deleteDoc(kind, id) {
    const doc = findDoc(kind, id);
    if (doc.status !== 'draft') throw bad('Chỉ xóa được bản nháp.');
    if (one('SELECT 1 FROM receipts WHERE order_id=?', id) || one('SELECT 1 FROM order_issues WHERE order_id=?', id)) throw bad('Đơn đã có phiếu xuất hoặc phiếu thu, hãy hủy đơn thay vì xóa.');
    run('DELETE FROM sales_docs WHERE id=?', id);
    if (doc.quote_id && !one('SELECT 1 FROM sales_docs WHERE quote_id=?', doc.quote_id)) setStatus(doc.quote_id, 'sent');
  }

  // ---------- receipts ----------
  function writeReceipt(data, withReturn = false) {
    const kind = data.kind === 'refund' ? 'refund' : 'collect';
    const amount = int(data.amount, 'Số tiền');
    if (!amount) throw bad('Nhập số tiền.');
    const customer = one('SELECT id FROM customers WHERE id=?', data.customer_id);
    if (!customer) throw bad(`Chọn ${config.labels.customer.toLowerCase()}.`);
    const b = books(customer.id); let orderId = null;
    if (kind === 'collect' && data.order_id) {
      const order = b.orders.get(data.order_id);
      if (!order) throw bad('Đơn không thuộc khách này.');
      if (order.status !== 'confirmed') throw bad('Chỉ thu tiền cho đơn đã xác nhận.');
      const left = Math.max(0, order.net - order.paid);
      if (amount > left) throw bad(`Đơn ${order.number} chỉ còn phải thu ${left.toLocaleString('vi-VN')}.`);
      orderId = order.id;
    }
    const { credit } = b.accounts.get(customer.id); let returnId = null;
    if (kind === 'refund' && data.return_id) {
      const r = getReturn(data.return_id); const cap = withReturn ? r.total - r.debt_offset - r.refunded : r.pending;
      if (r.customer_id !== customer.id || amount > cap) throw bad(`Phiếu trả ${r.number} chỉ còn phải hoàn ${cap.toLocaleString('vi-VN')}.`);
      returnId = r.id;
    } else if (kind === 'refund' && amount > credit) throw bad(`Khách chỉ còn dư ${credit.toLocaleString('vi-VN')} để hoàn.`);
    if (data.method && !pick(data.method, config.paymentMethods)) throw bad(`Hình thức thanh toán "${String(data.method).slice(0, 60)}" không còn dùng, tải lại trang rồi chọn lại.`);
    const id = crypto.randomUUID();
    run('INSERT INTO receipts(id,number,kind,customer_id,order_id,return_id,amount,method,note,occurred_at,created_at,shift_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', id, nextNumber('receipts', 'number', kind), kind, customer.id, orderId, returnId, amount,
      pick(data.method, config.paymentMethods) || (config.paymentMethods?.[0] ?? ''), str(data, 'note', { max: 300, label: 'Ghi chú' }), parseTime(data.occurred_at), now(), scope.shift);
    return id;
  }
  const receiptSelect = `SELECT r.*, c.name AS customer_name, c.code AS customer_code, c.address AS customer_address, c.phone AS customer_phone, s.number AS order_number, t.number AS return_number
    FROM receipts r JOIN customers c ON c.id=r.customer_id LEFT JOIN sales_docs s ON s.id=r.order_id LEFT JOIN sales_returns t ON t.id=r.return_id`;
  const receiptRow = (r) => r && ({ ...r, cancelled: Boolean(r.cancelled) });
  function listReceipts(params) {
    const where = ['1=1']; const args = [];
    for (const [key, column] of [['customer', 'customer_id'], ['kind', 'kind'], ['method', 'method']]) if (params.get(key)) { where.push(`r.${column}=?`); args.push(params.get(key)); }
    if (params.get('status')) { where.push('r.cancelled=?'); args.push(params.get('status') === 'cancelled' ? 1 : 0); }
    if (params.get('from')) { where.push('r.occurred_at>=?'); args.push(params.get('from')); }
    if (params.get('to')) { where.push('r.occurred_at<?'); args.push(params.get('to')); }
    let rows = all(`SELECT r.id, r.number, r.kind, r.customer_id, r.amount, r.cancelled, r.note, s.number AS order_number, t.number AS return_number FROM receipts r LEFT JOIN sales_docs s ON s.id=r.order_id LEFT JOIN sales_returns t ON t.id=r.return_id WHERE ${where.join(' AND ')} ORDER BY r.occurred_at DESC, r.number DESC`, ...args);
    const q = normalize(params.get('q')?.trim());
    if (q) { const names = customerText(); rows = rows.filter((r) => normalize(`${r.number} ${r.order_number ?? ''} ${r.return_number ?? ''} ${r.note}`).includes(q) || names.get(r.customer_id).includes(q)); }
    const [offset, limit] = page(params); const shown = rows.slice(offset, offset + limit).map((r) => r.id);
    const full = new Map(all(`${receiptSelect} WHERE r.id IN (SELECT value FROM json_each(?))`, JSON.stringify(shown)).map((r) => [r.id, receiptRow(r)]));
    const live = rows.filter((r) => !r.cancelled);
    return { count: rows.length, collected: sum(live.filter((r) => r.kind === 'collect'), (r) => r.amount), refunded: sum(live.filter((r) => r.kind === 'refund'), (r) => r.amount), rows: shown.map((id) => full.get(id)) };
  }

  // ---------- overview ----------
  function overview() {
    const b = books(); const day = today(); const month = day.slice(0, 7); const images = extras.images();
    const lastMonth = addDays(month + '-01', -1).slice(0, 7); const dayOfMonth = day.slice(8);
    const recent = addDays(lastMonth + '-01', -1); // nothing before last month is shown here
    const deliveries = [...b.orders.values()].flatMap((o) => [...o.deliveries, ...o.returns.map((r) => ({ ...r, revenue: -r.revenue, cost: -r.cost }))].filter((d) => d.occurred_at >= recent).map((d) => ({ ...d, day: dayKey(d.occurred_at), customer_id: o.customer_id })));
    const money = all('SELECT kind, amount, occurred_at FROM receipts WHERE cancelled=0 AND occurred_at>=?', recent).map((r) => ({ day: dayKey(r.occurred_at), amount: r.kind === 'collect' ? r.amount : -r.amount }));
    const thisMonth = deliveries.filter((d) => d.day.startsWith(month));
    const samePeriod = deliveries.filter((d) => d.day.startsWith(lastMonth) && d.day.slice(8) <= dayOfMonth);
    const days = Array.from({ length: 30 }, (_, i) => addDays(day, i - 29));
    const byDay = (rows, key) => rows.reduce((m, r) => m.set(r.day, (m.get(r.day) ?? 0) + r[key]), new Map());
    const revenue = byDay(deliveries, 'revenue'); const collected = byDay(money, 'amount');
    const customers = customerRows(b); const since = days[0];
    const topCustomers = [...groupBy(deliveries.filter((d) => d.day >= since), 'customer_id')].map(([id, rows]) => ({ id, name: customers.find((c) => c.id === id).name, revenue: sum(rows, (r) => r.revenue) }))
      .sort((x, y) => y.revenue - x.revenue).slice(0, 5);
    const from = new Date(Date.parse(since) - offset).toISOString();
    const topItems = all(`SELECT i.id,i.code,i.name,i.unit,sum(m.qty) AS qty FROM (
        SELECT dl.item_id, dl.qty FROM order_issues oi JOIN documents d ON d.id=oi.document_id JOIN document_lines dl ON dl.document_id=d.id WHERE d.status='completed' AND d.occurred_at>=?
        UNION ALL SELECT l.item_id, -l.qty FROM sales_return_lines l JOIN sales_returns r ON r.id=l.return_id WHERE r.cancelled=0 AND r.occurred_at>=?) m
      JOIN items i ON i.id=m.item_id GROUP BY i.id HAVING sum(m.qty)>0 ORDER BY sum(m.qty*i.price) DESC LIMIT 5`, from, from);
    const open = fullDocs([...b.orders.values()].filter((o) => ['confirmed', 'partial'].includes(o.stage)).map((o) => o.id), b); const quotes = all("SELECT status, valid_until, total FROM sales_docs WHERE kind='quote' AND status='sent'").map((d) => ({ ...d, stage: quoteStage(d) }));
    return {
      unused: !one('SELECT 1 FROM sales_docs LIMIT 1'), has_items: Boolean(one('SELECT 1 FROM items LIMIT 1')), revenue: sum(thisMonth, (d) => d.revenue), profit: sum(thisMonth, (d) => d.revenue - d.cost), revenue_before: sum(samePeriod, (d) => d.revenue),
      collected: sum(money.filter((m) => m.day.startsWith(month)), (m) => m.amount),
      receivable: sum(customers, (c) => Math.max(0, c.receivable)), overdue: sum(customers, (c) => c.overdue),
      to_deliver: open.sort((x, y) => (x.expected_at || '9999').localeCompare(y.expected_at || '9999')),
      shipping: extras.listShipments(new URLSearchParams({ state: 'open' })).rows.slice(0, 6), open_quotes: quotes.filter((d) => d.stage === 'sent').length, open_quotes_value: sum(quotes.filter((d) => d.stage === 'sent'), (d) => d.total),
      flows: days.map((d) => ({ day: d, revenue: revenue.get(d) ?? 0, collected: collected.get(d) ?? 0 })),
      late: customers.filter((c) => c.overdue > 0).sort((x, y) => y.overdue - x.overdue).slice(0, 6).map(({ id, name, overdue, late_days }) => ({ id, name, overdue, late_days })),
      top_customers: topCustomers, top_items: topItems.map((i) => ({ ...i, image: images[i.id] ?? '' })), recent: fullDocs(all("SELECT id FROM sales_docs WHERE kind='order' ORDER BY occurred_at DESC, number DESC LIMIT 6").map((d) => d.id), b), today: day,
    };
  }

  // ---------- demo seed ----------
  function clearSales() { extras.clear(); for (const t of ['receipts', 'return_moves', 'sales_return_lines', 'sales_returns', 'order_issues', 'sales_lines']) run(`DELETE FROM ${t}`); run("DELETE FROM sales_docs WHERE kind='order'"); run('DELETE FROM sales_docs'); run('DELETE FROM customers'); }
  function seedSales() {
    const id = (table, code) => one(`SELECT id FROM ${table} WHERE code=?`, code)?.id;
    const at = (n) => { const d = new Date(Date.now() - n * 864e5); d.setHours(9 + (n % 7), (n * 13) % 60, 0, 0); return new Date(Math.min(d.getTime(), Date.now())).toISOString(); };
    const docs = {}; const events = [];
    const when = (daysAgo, rank, fn) => events.push({ daysAgo, rank, fn });
    for (const c of seed.customers ?? []) saveCustomer({ ...c, tax_code: c.taxCode, group_id: c.group, term_days: c.termDays, credit_limit: c.creditLimit, opening_receivable: c.openingReceivable });
    extras.seed(seed, id);
    const payload = (d) => {
      const pct = groupOf(one('SELECT group_id FROM customers WHERE code=?', d.customer).group_id)?.discount ?? 0;
      return { ...d, customer_id: id('customers', d.customer), warehouse_id: id('warehouses', d.warehouse ?? seed.warehouses[0].code), tax_rate: d.taxRate, occurred_at: at(d.daysAgo),
        address: one('SELECT address FROM customers WHERE code=?', d.customer).address, expected_at: d.expectedDays === undefined ? '' : addDays(today(), -d.expectedDays),
        lines: d.lines.map(([code, n, price]) => ({ item_id: id('items', code), qty: n, unit_price: price, discount_pct: pct })) };
    };
    for (const d of seed.documents ?? []) when(d.daysAgo, 0, () => {
      const docId = kho.writeDocument({ type: d.type, warehouse_id: id('warehouses', d.warehouse), to_warehouse_id: id('warehouses', d.toWarehouse), supplier_id: id('suppliers', d.supplier), reason: d.reason,
        note: d.note ?? '', paid: d.paid ?? 0, occurred_at: at(d.daysAgo), lines: d.lines.map(([code, n, cost]) => ({ item_id: id('items', code), qty: n, actual_qty: n, unit_cost: cost })) });
      if (!d.draft) kho.completeDocument(docId);
    });
    for (const d of seed.quotes ?? []) when(d.daysAgo, 1, () => { docs[d.key] = writeDoc('quote', payload(d)); if (d.status !== 'draft') setStatus(docs[d.key], d.status); });
    for (const d of seed.orders ?? []) {
      when(d.daysAgo, 2, () => {
        const orderId = docs[d.key] = writeDoc('order', payload(d));
        if (d.quote) { run('UPDATE sales_docs SET quote_id=? WHERE id=?', docs[d.quote], orderId); setStatus(docs[d.quote], 'accepted'); }
        if (!d.draft) confirmOrder(orderId);
        if (d.cancelled) cancelOrder(orderId, d.cancelled);
      });
      for (const x of d.deliver ?? []) when(x.daysAgo, 3, () => deliver(docs[d.key], { occurred_at: at(x.daysAgo), lines: x.lines?.map(([code, n]) => ({ item_id: id('items', code), qty: n })) }));
      for (const p of d.pay ?? []) when(p.daysAgo, 4, () => writeReceipt({ ...p, customer_id: id('customers', d.customer), order_id: docs[d.key], occurred_at: at(p.daysAgo) }));
    }
    for (const s of seed.shipments ?? []) {
      when(s.daysAgo, 3.5, () => { docs[s.key] = extras.writeShipment({ ...s, order_id: docs[s.order], occurred_at: at(s.daysAgo) }); });
      for (const [daysAgo, status, note] of s.steps ?? []) when(daysAgo, 3.6, () => extras.moveShipment(docs[s.key], { status, note, occurred_at: at(daysAgo) }));
    }
    for (const r of seed.returns ?? []) when(r.daysAgo, 5, () => writeReturn({ ...r, order_id: docs[r.order], deduction_note: r.deductionNote, occurred_at: at(r.daysAgo), lines: r.lines.map(([code, n]) => ({ item_id: id('items', code), qty: n })) }));
    for (const r of seed.receipts ?? []) when(r.daysAgo, 5, () => writeReceipt({ ...r, customer_id: id('customers', r.customer), occurred_at: at(r.daysAgo) }));
    events.sort((x, y) => y.daysAgo - x.daysAgo || x.rank - y.rank).forEach((e) => e.fn());
  }
  const extras = createExtras({ db, config, kho, books, imageUrls, helpers: { str, int, pick, parseTime, parseDay, now, today, normalize, sum, bad, missing, nextNumber, findDoc, writeReturn, writeReceipt } });
  db.exec(onChange('shipments', ['INSERT', 'UPDATE', 'DELETE'], 'NULL', customerOf('ROW.order_id')));
  if (kho.seeded) tx(seedSales);

  // ---------- routes ----------
  function handle(method, path, params, body) {
    let m;
    if (path === '/api/demo/reset' && method === 'POST') {
      if (!demoEnabled || !seed) throw missing();
      tx(clearSales); kho.seedDemo(); tx(seedSales);
      return ok(200, { ok: true });
    }
    if (method === 'GET') {
      if (path === '/api/sales/overview') return ok(200, overview());
      if (path === '/api/sales/stock') return ok(200, sellable(params));
      if (path === '/api/customers') return ok(200, customerRows());
      if (path === '/api/receipts') return ok(200, listReceipts(params));
      if (path === '/api/returns') return ok(200, listReturns(params));
      if (path === '/api/orders.csv') {
        params.set('all', '1');
        const stages = { draft: 'Nháp', confirmed: 'Chờ xuất kho', partial: 'Xuất một phần', delivered: 'Đã giao đủ', cancelled: 'Đã hủy' };
        return csv([['Số đơn', 'Ngày', 'Khách', 'SĐT', 'Nhân viên', 'Kênh', 'Trạng thái', 'Tiền hàng', 'Giảm giá', 'VAT', config.labels.fee, 'Tổng', 'Khách trả hàng', 'Đã thu', 'Còn phải thu'],
          ...listDocs('order', params).rows.map((d) => [d.number, dayKey(d.occurred_at), d.customer_name, d.customer_phone, d.salesperson, d.channel, stages[d.stage], d.subtotal, d.discount, d.tax, d.fee, d.total, d.returned_total, d.paid, d.remaining])]);
      }
      if (path === '/api/debts.csv') {
        return csv([['Mã', 'Khách', 'SĐT', 'Nhóm', 'Nợ hiện tại', 'Nợ đầu kỳ còn lại', 'Chưa đến hạn', 'Quá hạn 1-30 ngày', 'Quá hạn 31-60 ngày', 'Quá hạn trên 60 ngày', 'Khách trả trước', 'Hạn mức nợ'],
          ...customerRows().filter((c) => c.receivable !== 0).map((c) => [c.code, c.name, c.phone, c.group, c.receivable, c.aging.opening, c.aging.current, c.aging.d30, c.aging.d60, c.aging.over, c.credit + c.deposits, c.credit_limit || ''])]);
      }
    }
    if (path === '/api/returns' && method === 'POST') return ok(201, getReturn(tx(() => writeReturn(body))));
    if ((m = /^\/api\/returns\/([\w-]+)(\/cancel)?$/.exec(path))) {
      if (!m[2] && method === 'GET') return ok(200, getReturn(m[1]));
      if (m[2] && method === 'POST') { tx(() => cancelReturn(m[1])); return ok(200, getReturn(m[1])); }
    }
    const extra = extras.handle(method, path, params, body); if (extra) return extra;
    if (path === '/api/customers' && method === 'POST') return ok(201, { id: tx(() => saveCustomer(body)) });
    if ((m = /^\/api\/customers\/([\w-]+)$/.exec(path))) {
      if (method === 'GET') return ok(200, getCustomer(m[1]));
      if (method === 'PUT') return ok(200, { id: tx(() => saveCustomer(body, m[1])) });
    }
    if (path === '/api/receipts' && method === 'POST') { const id = tx(() => writeReceipt(body)); return ok(201, receiptRow(one(`${receiptSelect} WHERE r.id=?`, id))); }
    if ((m = /^\/api\/receipts\/([\w-]+)(\/cancel)?$/.exec(path))) {
      const row = receiptRow(one(`${receiptSelect} WHERE r.id=?`, m[1]));
      if (!row) throw missing();
      if (!m[2] && method === 'GET') return ok(200, row);
      if (m[2] && method === 'POST') { if (row.cancelled) throw bad('Phiếu đã hủy.'); tx(() => run('UPDATE receipts SET cancelled=1 WHERE id=?', row.id)); return ok(200, { ...row, cancelled: true }); }
    }
    if ((m = /^\/api\/(quote|order)s$/.exec(path))) {
      if (method === 'GET') return ok(200, listDocs(m[1], params));
      if (method === 'POST') {
        const id = tx(() => { if (m[1] === 'order') return submitOrder(body); const q = writeDoc('quote', body); if (body.action === 'send') setStatus(q, 'sent'); return q; });
        return ok(201, getDoc(m[1], id));
      }
    }
    if ((m = /^\/api\/(quote|order)s\/([\w-]+)(?:\/(\w+))?$/.exec(path))) {
      const [, kind, id, action] = m; const key = `${method} ${action ?? ''}`.trim();
      if (key === 'GET') return ok(200, getDoc(kind, id));
      if (key === 'DELETE') { tx(() => deleteDoc(kind, id)); return ok(200, { ok: true }); }
      if (key === 'PUT') {
        tx(() => { if (kind === 'order') return submitOrder(body, id); writeDoc('quote', body, id); if (body.action === 'send') setStatus(id, 'sent'); return id; });
        return ok(200, getDoc(kind, id));
      }
      const steps = kind === 'quote' ? {
        'POST send': () => { if (findDoc('quote', id).status !== 'draft') throw bad('Báo giá đã được gửi.'); setStatus(id, 'sent'); },
        'POST reject': () => { if (!['draft', 'sent'].includes(findDoc('quote', id).status)) throw bad('Báo giá đã đóng.'); setStatus(id, 'rejected', str(body, 'reason', { max: 300 })); },
      } : {
        'POST confirm': () => confirmOrder(id),
        'POST deliver': () => { deliver(id, body); checkLimit(findDoc('order', id).customer_id); },
        'POST cancel': () => cancelOrder(id, str(body, 'reason', { max: 300 })),
        'POST reopen': () => {
          reopen(id);
        },
        'POST pick': () => {
          if (findDoc('order', id).status !== 'confirmed') throw bad('Chỉ nhặt hàng cho đơn đã xác nhận.');
          run('UPDATE sales_docs SET picking=? WHERE id=?', pick(body.state, ['picking', 'picked']), id);
        },
      };
      if (kind === 'quote' && key === 'POST convert') return ok(201, getDoc('order', tx(() => convertQuote(id))));
      if (steps[key]) { tx(steps[key]); return ok(200, getDoc(kind, id)); }
    }
    if (method === 'POST' && (m = /^\/api\/documents\/([\w-]+)\/cancel$/.exec(path))) { // a stock issue that belongs to an order
      const link = one('SELECT order_id FROM order_issues WHERE document_id=?', m[1]);
      if (link) return tx(() => { noReturns(link.order_id); run("UPDATE shipments SET status='cancelled' WHERE document_id=?", m[1]); return kho.handle(method, path, params, body); });
    }
    const out = kho.handle(method, path, params, body);
    if (method === 'GET' && (m = /^\/api\/items(?:\/([\w-]+))?$/.exec(path))) {
      const images = extras.images();
      for (const i of m[1] ? [out.body] : out.body) i.image = images[i.id] ?? '';
      const moves = m[1] && new Map(all('SELECT m.ledger_id, r.id, r.number FROM return_moves m JOIN sales_returns r ON r.id=m.return_id').map((r) => [r.ledger_id, r]));
      if (moves) for (const l of out.body.ledger) if (moves.has(l.id)) Object.assign(l, { type: 'customer_return', return_id: moves.get(l.id).id, number: moves.get(l.id).number });
    }
    if (method === 'GET' && (path === '/api/stock' || /^\/api\/documents\/[\w-]+$/.test(path))) { const images = extras.images(); for (const i of out.body.lines ?? out.body) i.image = images[i.item_id ?? i.id] ?? ''; }
    if (method === 'GET' && (m = /^\/api\/documents\/([\w-]+)$/.exec(path))) out.body.order = one('SELECT s.id, s.number FROM order_issues oi JOIN sales_docs s ON s.id=oi.order_id WHERE oi.document_id=?', m[1]) ?? null;
    return out;
  }
  return { handle, hooks: kho.hooks, scope, one, all, run, tx, books, kho, saveCustomer, nextNumber, customerRows, priceBooks: extras.listBooks, seeded: kho.seeded };
}
