// Around the sales engine: accounts and permissions, approval by a manager, price guard, audit log, safe retries,
// settings kept in the database, import, cash shifts. Runs in Node (module.mjs) and in the browser demo (src/localApi.js).
import { createSales, HttpError } from './sales.js';
import { createImport } from './import.js';
import { bookFor, linePrice, lineAmount } from './src/price.js';

export { HttpError };
export const PERMISSIONS = {
  sell: 'Bán hàng, lập đơn và báo giá', credit: 'Bán ghi nợ', price: 'Bán thấp hơn mức giảm tối đa', refund: 'Nhận trả hàng và hoàn tiền', cancel: 'Hủy chứng từ',
  money: 'Thu tiền và công nợ', customers: 'Sửa nhóm, hạn mức và nợ đầu kỳ của khách', prices: 'Hàng hóa, giá bán, bảng giá', stock: 'Nhập, chuyển, kiểm kho',
  cost: 'Xem giá vốn và lãi gộp', reports: 'Xem tổng quan, xuất file', settings: 'Cấu hình, nhật ký, sao lưu', users: 'Quản lý tài khoản',
};
export const ALL = Object.keys(PERMISSIONS);
export const DEFAULT_ROLES = [
  { id: 'owner', label: 'Chủ cửa hàng', can: ALL, maxDiscount: 100 },
  { id: 'manager', label: 'Quản lý', can: ALL.filter((p) => !['settings', 'users'].includes(p)), maxDiscount: 100 },
  { id: 'cashier', label: 'Thu ngân', can: ['sell', 'credit', 'money'], maxDiscount: 5 },
  { id: 'stock', label: 'Thủ kho', can: ['stock', 'cost'], maxDiscount: 0 },
];
const NEED = { price: 'Giá bán thấp hơn mức bạn được giảm', credit: 'Bán ghi nợ', refund: 'Trả hàng và hoàn tiền', cancel: 'Hủy chứng từ', customers: 'Sửa nhóm, hạn mức hoặc nợ đầu kỳ của khách' };

// [method, path, who may call it, what the log says]. Anything not listed is open to the owner only.
const ANY = 'sell|money|stock|reports|prices';
const ROUTES = [
  ['GET', '/api/(categories|warehouses|items|stock|price-books|sales/stock)', ANY], ['GET', '/api/items/:id', ANY],
  ['GET', '/api/sales/overview', 'reports'], ['GET', '/api/overview', 'reports|stock'], ['GET', '/api/(orders|debts).csv', 'reports'], ['GET', '/api/stock.csv', 'stock&cost'],
  ['GET', '/api/customers(/:id)?', 'sell|money|reports'], ['GET', '/api/(orders|quotes|returns|shipments)(/:id)?', 'sell|money|stock|reports'],
  ['GET', '/api/receipts(/:id)?', 'sell|money|reports'], ['GET', '/api/(suppliers|documents)(/:id)?', 'stock'],
  ['POST', '/api/quotes', 'sell', 'Tạo báo giá', 'quote.created'], ['PUT', '/api/quotes/:id', 'sell', 'Sửa báo giá', 'quote.updated'], ['DELETE', '/api/quotes/:id', 'sell', 'Xóa báo giá nháp', 'quote.deleted'],
  ['POST', '/api/quotes/:id/send', 'sell', 'Gửi báo giá', 'quote.sent'], ['POST', '/api/quotes/:id/reject', 'sell', 'Khách từ chối báo giá', 'quote.rejected'], ['POST', '/api/quotes/:id/convert', 'sell', 'Chuyển báo giá thành đơn', 'order.created'],
  ['POST', '/api/orders', 'sell', 'Tạo đơn', 'order.created'], ['PUT', '/api/orders/:id', 'sell', 'Sửa đơn', 'order.updated'], ['DELETE', '/api/orders/:id', 'sell', 'Xóa đơn nháp', 'order.deleted'],
  ['POST', '/api/orders/:id/confirm', 'sell', 'Xác nhận đơn', 'order.confirmed'], ['POST', '/api/orders/:id/reopen', 'sell', 'Mở lại đơn', 'order.reopened'],
  ['POST', '/api/orders/:id/deliver', 'sell|stock', 'Xuất kho cho đơn', 'order.delivered'], ['POST', '/api/orders/:id/pick', 'sell|stock', '', 'order.picking'], ['POST', '/api/orders/:id/cancel', 'cancel', 'Hủy đơn', 'order.cancelled'],
  ['POST', '/api/returns', 'refund', 'Nhận trả hàng', 'return.created'], ['POST', '/api/returns/:id/cancel', 'cancel', 'Hủy phiếu trả', 'return.cancelled'],
  ['POST', '/api/receipts', (b) => b.kind === 'refund' ? 'refund' : 'money|sell', (b) => b.kind === 'refund' ? 'Chi hoàn tiền' : 'Thu tiền', 'receipt.created'], ['POST', '/api/receipts/:id/cancel', 'cancel', 'Hủy phiếu thu chi', 'receipt.cancelled'],
  ['POST', '/api/shipments', 'sell|stock', 'Tạo vận đơn', 'shipment.created'], ['PUT', '/api/shipments/:id', 'sell|stock', 'Sửa vận đơn', 'shipment.updated'],
  ['POST', '/api/shipments/:id/status', 'sell|stock', 'Đổi trạng thái vận đơn', 'shipment.moved'], ['POST', '/api/shipments/:id/cod', 'sell|money', 'Nhận tiền thu hộ', 'shipment.paid'],
  ['POST', '/api/customers', 'sell', 'Thêm khách', 'customer.created'], ['PUT', '/api/customers/:id', 'sell', 'Sửa khách', 'customer.updated'],
  ['POST', '/api/price-books', 'prices', 'Thêm bảng giá', 'prices.changed'], ['PUT', '/api/price-books/:id', 'prices', 'Sửa bảng giá', 'prices.changed'], ['DELETE', '/api/price-books/:id', 'prices', 'Xóa bảng giá', 'prices.changed'],
  ['POST', '/api/items', 'prices', 'Thêm hàng', 'item.created'], ['PUT', '/api/items/:id', 'prices', 'Sửa hàng', 'item.updated'], ['PUT', '/api/items/:id/image', 'prices', '', 'item.updated'],
  ['POST', '/api/warehouses', 'stock', 'Thêm kho', 'warehouse.changed'], ['PUT', '/api/warehouses/:id', 'stock', 'Sửa kho', 'warehouse.changed'],
  ['POST', '/api/suppliers', 'stock', 'Thêm nhà cung cấp', 'supplier.changed'], ['PUT', '/api/suppliers/:id', 'stock', 'Sửa nhà cung cấp', 'supplier.changed'], ['POST', '/api/suppliers/:id/payments', 'stock&money', 'Trả tiền nhà cung cấp', 'supplier.paid'],
  ['POST', '/api/suppliers/:id/payments/:id/cancel', 'stock&cancel', 'Hủy khoản trả nhà cung cấp', 'supplier.paid'],
  ['POST', '/api/documents', 'stock', 'Lập phiếu kho', 'stock.changed'], ['PUT', '/api/documents/:id', 'stock', 'Sửa phiếu kho', 'stock.changed'], ['DELETE', '/api/documents/:id', 'stock', 'Xóa phiếu kho tạm', 'stock.changed'],
  ['POST', '/api/documents/:id/complete', 'stock', 'Hoàn thành phiếu kho', 'stock.changed'], ['POST', '/api/documents/:id/cancel', 'stock&cancel', 'Hủy phiếu kho', 'stock.changed'],
  ['POST', '/api/import/items', 'prices&stock', 'Nhập danh sách hàng', 'item.imported'], ['POST', '/api/import/customers', 'customers', 'Nhập danh sách khách', 'customer.imported'],
  ['GET', '/api/shift', 'sell|money'], ['GET', '/api/shifts(/:id)?', 'reports'], ['POST', '/api/shift/open', 'sell|money', 'Mở ca', 'shift.opened'], ['POST', '/api/shift/move', 'sell|money', 'Thu chi trong ca', 'shift.moved'], ['POST', '/api/shift/close', 'sell|money', 'Chốt ca', 'shift.closed'],
  ['GET', '/api/users', 'users'], ['POST', '/api/users', 'users', 'Thêm tài khoản', 'user.changed'], ['PUT', '/api/users/:id', 'users', 'Sửa tài khoản', 'user.changed'], ['PUT', '/api/roles', 'users', 'Sửa quyền', 'user.changed'],
  ['PUT', '/api/settings', 'settings', 'Sửa cấu hình', 'settings.changed'], ['GET', '/api/audit', 'settings'], ['POST', '/api/demo/reset', 'settings', 'Nạp lại dữ liệu mẫu', 'demo.reset'],
].map(([method, path, can, label = '', event = '']) => ({ method, can, label, event, re: new RegExp('^' + path.replaceAll('.csv', '\\.csv').replaceAll('/:id', '/([\\w-]+)') + '$') }));

// ---------- settings that can be changed on screen ----------
const text = (max) => (v) => typeof v === 'string' && v.length <= max ? v.trim() : undefined;
const number = (min, max) => (v) => Number.isFinite(Number(v)) && v !== '' && Number(v) >= min && Number(v) <= max ? Number(v) : undefined;
const flag = (v) => typeof v === 'boolean' ? v : undefined;
const oneOf = (...list) => (v) => list.includes(v) ? v : undefined;
const words = (min = 0) => (v) => { const out = Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().slice(0, 60)).filter(Boolean))] : null; return out && out.length >= min && out.length <= 60 ? out : undefined; };
const shape = (fields) => (v) => { if (!v || typeof v !== 'object') return undefined; const out = {}; for (const [k, check] of Object.entries(fields)) { if (v[k] === undefined) continue; out[k] = check(v[k]); if (out[k] === undefined) return undefined; } return out; };
const picture = (v) => v === '' || /^\/[\w./-]+$/.test(v) || (typeof v === 'string' && v.length < 300_000 && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v)) ? v : undefined;
export const SETTINGS = {
  brand: shape({ name: (v) => text(60)(v) || undefined, accent: (v) => /^#[0-9a-f]{6}$/i.test(v) ? v : undefined, logo: picture }),
  company: shape({ name: text(160), address: text(300), phone: text(60), taxCode: text(40), bank: text(200) }),
  transfer: shape({ bin: (v) => /^(\d{6})?$/.test(v) ? v : undefined, account: (v) => /^[A-Za-z0-9]{0,19}$/.test(v) ? v : undefined, name: text(50) }),
  customerGroups: (v) => { if (!Array.isArray(v) || !v.length || v.length > 30) return undefined; const out = v.map((g) => ({ id: /^[\w-]{1,40}$/.test(g?.id ?? '') ? g.id : crypto.randomUUID().slice(0, 8), label: text(60)(g?.label), discount: number(0, 100)(g?.discount) })); return out.every((g) => g.label && g.discount !== undefined) && new Set(out.map((g) => g.id)).size === out.length ? out : undefined; },
  channels: words(), carriers: words(), returnReasons: words(), units: words(1), paymentMethods: words(1), salespeople: words(),
  taxRates: (v) => { const out = Array.isArray(v) ? [...new Set(v.map(Number))].sort((a, b) => a - b) : []; return out.length && out.length < 12 && out.every((n) => n >= 0 && n <= 100) ? out : undefined; },
  defaultTaxRate: number(0, 100), quoteValidDays: number(1, 365), quoteTerms: text(1000), priceRounding: number(1, 1e6), creditLimit: oneOf('warn', 'block', 'off'), showProfit: flag, allowNegativeStock: flag, warehousePages: flag, layout: oneOf('side', 'top'), shifts: oneOf('off', 'optional', 'required'),
};
const SETTING_NAMES = { brand: 'Tên, màu, logo', company: 'Thông tin cửa hàng', transfer: 'Tài khoản nhận chuyển khoản', customerGroups: 'Nhóm khách', channels: 'Kênh bán', carriers: 'Đơn vị giao', returnReasons: 'Lý do trả hàng', units: 'Đơn vị tính', paymentMethods: 'Hình thức thanh toán', salespeople: 'Nhân viên bán', taxRates: 'Thuế suất', defaultTaxRate: 'Thuế mặc định',
  quoteValidDays: 'Hạn báo giá', quoteTerms: 'Điều khoản báo giá', priceRounding: 'Làm tròn giá', creditLimit: 'Hạn mức nợ', showProfit: 'Hiện lãi gộp', allowNegativeStock: 'Bán khi thiếu tồn', warehousePages: 'Trang kho', layout: 'Vị trí menu', shifts: 'Ca thu ngân' };
const merge = (target, values) => { for (const [k, v] of Object.entries(values)) target[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...target[k], ...v } : v; };

const DEFAULTS = { layout: 'side', shifts: 'optional', transfer: { bin: '', account: '', name: '' }, transferMethod: 'Chuyển khoản' };
const ok = (status, body) => ({ status, body });
const bad = (message) => new HttpError(400, message);

// `passwords` = { hash(password), verify(password, stored) }; without it (browser demo) accounts have no password.
export function createPlatform({ db, config: file, seed, demoEnabled = false, imageUrls = false, passwords = null, onEvent = null }) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL,
    verifier TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login TEXT);
  CREATE TABLE IF NOT EXISTS requests (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, route TEXT NOT NULL, status INTEGER, body TEXT, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id TEXT NOT NULL, user_name TEXT NOT NULL, action TEXT NOT NULL, event TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', approved_by TEXT NOT NULL DEFAULT '');
  CREATE INDEX IF NOT EXISTS audit_at ON audit(at DESC);
  CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, user_name TEXT NOT NULL, opened_at TEXT NOT NULL, opening_cash INTEGER NOT NULL DEFAULT 0,
    closed_at TEXT, counted_cash INTEGER, expected_cash INTEGER, summary TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');
  CREATE UNIQUE INDEX IF NOT EXISTS shifts_open ON shifts(user_id) WHERE closed_at IS NULL;
  CREATE TABLE IF NOT EXISTS shift_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('in','out')),
    amount INTEGER NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL);
`);
  if (demoEnabled) passwords = null; // the demo people have none
  const config = structuredClone({ ...DEFAULTS, ...file });
  const stored = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, JSON.parse(r.value)]));
  let roles = DEFAULT_ROLES;
  const loadRoles = (saved) => { const list = (saved ?? file.roles ?? DEFAULT_ROLES).filter((r) => r.id !== 'owner'); roles = [DEFAULT_ROLES[0], ...list.map((r) => ({ ...r, can: r.can.filter((p) => ALL.includes(p)) }))]; };
  loadRoles(stored.roles); delete stored.roles; merge(config, stored);

  const sales = createSales({ db, config, seed, demoEnabled, imageUrls });
  const { one, all, run, tx, books } = sales; const now = () => new Date().toISOString();
  const importer = createImport({ sales, config });
  const staffList = () => { // whoever may sell can be put on an order
    const names = all('SELECT name, role FROM users WHERE active=1').filter((u) => roleOf(u.role)?.can.includes('sell')).map((u) => u.name);
    config.salespeople = [...new Set([...(stored.salespeople ?? file.salespeople ?? []), ...names])];
  };
  const roleOf = (id) => roles.find((r) => r.id === id);
  // A new shop needs a warehouse and a walk-in customer before the first sale.
  function prepare() {
    if (demoEnabled) return;
    tx(() => {
      if (!one('SELECT 1 FROM warehouses LIMIT 1')) sales.kho.saveWarehouse({ name: 'Cửa hàng' });
      const code = config.walkInCustomer ||= 'KHACHLE';
      if (!one('SELECT 1 FROM customers WHERE code=?', code)) sales.saveCustomer({ code, name: 'Khách lẻ', group_id: config.customerGroups?.[0]?.id });
    });
  }
  prepare(); staffList();

  // ---------- people ----------
  const person = (u) => { const role = roleOf(u?.role); return u && role && { id: u.id, name: u.name, username: u.username ?? '', role: role.id, can: role.can, maxDiscount: role.maxDiscount ?? 0 }; };
  const getUser = (id) => { const u = one('SELECT * FROM users WHERE id=? AND active=1', id); return u ? person(u) : null; };
  const may = (user, rule) => user.role === 'owner' || (rule ? rule.split('|').some((part) => part.split('&').every((p) => user.can.includes(p))) : false);
  const attempts = new Map(); // failed passwords slow down the next try, per name and address
  function checkPassword(username, password, ip = '') {
    const key = String(username).toLowerCase() + '|' + ip; const t = attempts.get(key); const wait = t && t.until - Date.now();
    if (wait > 0) throw new HttpError(429, `Sai nhiều lần, thử lại sau ${Math.ceil(wait / 1000)} giây.`);
    const u = typeof username === 'string' && one('SELECT * FROM users WHERE username=? AND active=1', username.trim());
    const good = passwords ? typeof password === 'string' && password.length < 512 && passwords.verify(password, u?.verifier || passwords.dummy) && Boolean(u?.verifier) : Boolean(u);
    if (!good) {
      const n = (t?.n ?? 0) + 1; attempts.set(key, { n, until: n < 5 ? 0 : Date.now() + Math.min(900, 2 ** (n - 5) * 10) * 1000 });
      if (attempts.size > 5000) attempts.delete(attempts.keys().next().value);
      throw new HttpError(401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }
    attempts.delete(key); return u;
  }
  function login(username, password, ip) { const u = checkPassword(username, password, ip); run('UPDATE users SET last_login=? WHERE id=?', now(), u.id); return person(u); }
  function saveUser(data, id, actor) {
    const old = id ? one('SELECT * FROM users WHERE id=?', id) : null; if (id && !old) throw new HttpError(404, 'Không tìm thấy.');
    const username = String(data.username ?? old?.username ?? '').trim(); const name = String(data.name ?? old?.name ?? '').trim(); const role = data.role ?? old?.role; const active = data.active === undefined ? old?.active ?? 1 : Number(Boolean(data.active));
    if (!/^[\w.@-]{3,60}$/.test(username)) throw bad('Tên đăng nhập từ 3 ký tự, chỉ gồm chữ không dấu, số và . _ - @');
    if (!name || name.length > 60) throw bad('Nhập tên nhân viên.');
    if (!roleOf(role)) throw bad('Chọn vai trò.');
    if (actor && actor.role !== 'owner' && [role, old?.role].includes('owner')) throw new HttpError(403, 'Chỉ chủ cửa hàng sửa được tài khoản chủ cửa hàng.');
    if (one('SELECT 1 FROM users WHERE username=? AND id<>?', username, id ?? '')) throw bad('Tên đăng nhập đã có người dùng.');
    if (old?.role === 'owner' && old.active && (role !== 'owner' || !active) && !one("SELECT 1 FROM users WHERE role='owner' AND active=1 AND id<>?", id)) throw bad('Phải còn ít nhất một chủ cửa hàng.');
    let verifier = old?.verifier ?? '';
    if (data.password || (passwords && !verifier)) { if (typeof data.password !== 'string' || data.password.length < 8 || data.password.length > 200) throw bad('Mật khẩu từ 8 ký tự.'); if (passwords) verifier = passwords.hash(data.password); }
    const userId = id ?? crypto.randomUUID();
    if (old) run('UPDATE users SET username=?,name=?,role=?,active=?,verifier=? WHERE id=?', username, name, role, active, verifier, id);
    else run('INSERT INTO users(username,name,role,active,verifier,id,created_at) VALUES (?,?,?,?,?,?,?)', username, name, role, active, verifier, userId, now());
    if (old && (data.password || !active)) sessionsOf(userId); // signed-in devices of this account must sign in again
    staffList(); return userId;
  }
  let sessionsOf = () => {}; const onSignOut = (fn) => { sessionsOf = fn; };
  const listUsers = () => ({ roles, permissions: PERMISSIONS, users: all('SELECT id,username,name,role,active,created_at,last_login FROM users ORDER BY active DESC, created_at').map((u) => ({ ...u, active: Boolean(u.active) })) });
  function saveRoles(data) {
    if (!Array.isArray(data.roles) || data.roles.length > 20) throw bad('Dữ liệu không hợp lệ.');
    const list = data.roles.filter((r) => r.id !== 'owner').map((r) => ({ id: /^[\w-]{2,40}$/.test(r.id ?? '') ? r.id : crypto.randomUUID().slice(0, 8), label: text(60)(r.label), can: ALL.filter((p) => p !== 'users' && r.can?.includes(p)), maxDiscount: number(0, 100)(r.maxDiscount) }));
    if (list.some((r) => !r.label || r.maxDiscount === undefined)) throw bad('Vai trò cần có tên và mức giảm từ 0 đến 100%.');
    const lost = one(`SELECT name FROM users WHERE role<>'owner' AND role NOT IN (SELECT value FROM json_each(?))`, JSON.stringify(list.map((r) => r.id)));
    if (lost) throw bad(`${lost.name} đang giữ vai trò bị xóa.`);
    putSetting('roles', list); loadRoles(list); staffList();
  }

  // ---------- settings ----------
  const putSetting = (key, value) => run('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
  function saveSettings(data) {
    const values = {};
    for (const [key, value] of Object.entries(data)) {
      const v = SETTINGS[key]?.(value); if (v === undefined) throw bad(`Giá trị của "${key}" không hợp lệ.`); values[key] = v;
    }
    const next = { ...config, ...values };
    if (!next.taxRates.includes(next.defaultTaxRate)) throw bad('Thuế suất mặc định phải nằm trong danh sách thuế suất.');
    if (values.customerGroups) { const lost = one('SELECT name FROM customers WHERE group_id<>\'\' AND group_id NOT IN (SELECT value FROM json_each(?))', JSON.stringify(values.customerGroups.map((g) => g.id))); if (lost) throw bad(`Nhóm đang có khách (${lost.name}) thì chưa xóa được.`); }
    for (const [key, v] of Object.entries(values)) { stored[key] = v && typeof v === 'object' && !Array.isArray(v) ? { ...stored[key], ...v } : v; putSetting(key, stored[key]); }
    merge(config, values); staffList(); return Object.keys(values);
  }

  // ---------- cash shifts ----------
  const cashMethod = () => config.paymentMethods[0];
  function shiftSummary(s) {
    const rows = all('SELECT kind, method, sum(amount) AS amount, count(*) AS n FROM receipts WHERE shift_id=? AND cancelled=0 GROUP BY kind, method', s.id);
    const moves = all('SELECT * FROM shift_moves WHERE shift_id=? ORDER BY id', s.id); const total = (list, fn) => list.filter(fn).reduce((n, r) => n + r.amount, 0);
    const cash_in = total(rows, (r) => r.kind === 'collect' && r.method === cashMethod()); const cash_out = total(rows, (r) => r.kind === 'refund' && r.method === cashMethod());
    const methods = config.paymentMethods.map((m) => ({ method: m, amount: total(rows, (r) => r.method === m && r.kind === 'collect') - total(rows, (r) => r.method === m && r.kind === 'refund') })).filter((m) => m.amount);
    return { methods, collected: total(rows, (r) => r.kind === 'collect'), refunded: total(rows, (r) => r.kind === 'refund'), count: rows.reduce((n, r) => n + r.n, 0), cash_in, cash_out, moves,
      expected: s.opening_cash + cash_in - cash_out + total(moves, (m) => m.kind === 'in') - total(moves, (m) => m.kind === 'out') };
  }
  const openShift = (user) => one('SELECT * FROM shifts WHERE user_id=? AND closed_at IS NULL', user.id);
  const shiftView = (s) => s && ({ ...s, ...(s.closed_at ? JSON.parse(s.summary) : shiftSummary(s)) });
  const amountOf = (v, label) => { const n = Math.round(Number(v ?? 0)); if (!Number.isFinite(n) || n < 0 || n > 1e12) throw bad(`${label} không hợp lệ.`); return n; };
  function shiftAction(action, data, user) {
    const s = openShift(user);
    if (action === 'open') {
      if (s) throw bad('Bạn đang có ca mở.');
      const id = crypto.randomUUID(); run('INSERT INTO shifts(id,number,user_id,user_name,opened_at,opening_cash) VALUES (?,?,?,?,?,?)', id, sales.nextNumber('shifts', 'number', 'shift'), user.id, user.name, now(), amountOf(data.opening_cash, 'Tiền đầu ca')); return id;
    }
    if (!s) throw bad('Chưa mở ca.');
    if (action === 'move') {
      const amount = amountOf(data.amount, 'Số tiền'); const reason = String(data.reason ?? '').trim().slice(0, 200); if (!amount || !reason) throw bad('Nhập số tiền và lý do.');
      run('INSERT INTO shift_moves(shift_id,kind,amount,reason,at) VALUES (?,?,?,?,?)', s.id, data.kind === 'in' ? 'in' : 'out', amount, reason, now());
    } else {
      const summary = shiftSummary(s);
      run('UPDATE shifts SET closed_at=?, counted_cash=?, expected_cash=?, summary=?, note=? WHERE id=?', now(), amountOf(data.counted_cash, 'Tiền đếm được'), summary.expected, JSON.stringify(summary), String(data.note ?? '').trim().slice(0, 500), s.id);
    }
    return s.id;
  }

  // ---------- rules that depend on what is being written ----------
  // The lowest value this seller may ask for these goods: today's price for this customer, minus the role's maximum discount.
  function underPriced(body, user, current) {
    if (!Array.isArray(body.lines)) return false;
    const list = sales.priceBooks(); const customer = one('SELECT id, group_id FROM customers WHERE id=?', body.customer_id); const book = bookFor(list, customer);
    const agreed = new Map((current?.lines ?? []).map((l) => [l.item_id, l.unit_price * (1 - l.discount_pct / 100)])); // what the order already says was settled before
    const share = current?.subtotal > 0 ? 1 - current.discount / current.subtotal : 1; // a discount on the whole order counts for each of its goods
    let lowest = 0; let settled = 0; let asked = 0; // two floors: the role's own limit, and what the order already costs
    for (const l of body.lines) {
      const item = one('SELECT id, price FROM items WHERE id=?', l?.item_id); if (!item) return false; // the engine gives the proper message
      const p = linePrice(item, book, customer, config); const n = Number(l.qty) || 0; const own = p.unit_price * (1 - p.discount_pct / 100) * (1 - (user.maxDiscount ?? 0) / 100);
      lowest += own * n; settled += (agreed.has(item.id) ? agreed.get(item.id) * share : own) * n; asked += lineAmount(l);
    }
    return asked - (Number(body.discount) || 0) < Math.min(lowest, settled) - body.lines.length;
  }
  function needs(route, body, user, id) {
    const out = [];
    if (/^\/api\/(orders|quotes)/.test(route.path) && ['POST', 'PUT'].includes(route.method) && !route.action && !user.can.includes('price')) {
      const kind = route.path.startsWith('/api/orders') ? 'order' : 'quote'; const current = id && one('SELECT id, discount, subtotal FROM sales_docs WHERE id=? AND kind=?', id, kind);
      if (underPriced(body, user, current && { ...current, lines: all('SELECT item_id, unit_price, discount_pct FROM sales_lines WHERE doc_id=?', id) })) out.push('price');
    }
    if (/^\/api\/customers/.test(route.path) && ['POST', 'PUT'].includes(route.method) && !user.can.includes('customers')) {
      const old = id ? one('SELECT group_id, credit_limit, opening_receivable, term_days FROM customers WHERE id=?', id) : { group_id: '', credit_limit: 0, opening_receivable: 0, term_days: 0 }; const first = config.customerGroups?.[0]?.id;
      if (old && (['credit_limit', 'opening_receivable', 'term_days'].some((k) => (Number(body[k]) || 0) !== old[k]) || ((body.group_id ?? '') !== old.group_id && !(['', first].includes(body.group_id ?? '') && ['', first].includes(old.group_id))))) out.push('customers');
    }
    return out;
  }
  // Selling on credit is only known once the order is written, so it is checked right before the commit.
  function leavesDebt(path, id) {
    if (!/^\/api\/orders/.test(path)) return false;
    return owedOn(id ?? one("SELECT id FROM sales_docs WHERE kind='order' ORDER BY rowid DESC LIMIT 1")?.id) > 0;
  }
  // What the customer owes on an order, without the cash a carrier is still to collect.
  function owedOn(orderId) {
    const doc = orderId && one('SELECT customer_id FROM sales_docs WHERE id=?', orderId); if (!doc) return 0;
    const cod = one("SELECT coalesce(sum(cod),0) AS n FROM shipments WHERE order_id=? AND receipt_id IS NULL AND status NOT IN ('returned','cancelled')", orderId).n;
    return Math.max(0, (books(doc.customer_id).orders.get(orderId)?.outstanding ?? 0) - cod);
  }

  // ---------- log ----------
  function describe(path, body, id, before) {
    if (/^\/api\/items\/[\w-]+$/.test(path) && before) { const after = one('SELECT price, name FROM items WHERE id=?', id); return before.price === after.price ? '' : `Giá bán ${before.price.toLocaleString('vi-VN')} thành ${after.price.toLocaleString('vi-VN')}`; }
    if (/^\/api\/customers\/[\w-]+$/.test(path) && before) { const after = one('SELECT * FROM customers WHERE id=?', id); return [['credit_limit', 'Hạn mức'], ['opening_receivable', 'Nợ đầu kỳ'], ['term_days', 'Số ngày nợ'], ['group_id', 'Nhóm']].filter(([k]) => before[k] !== after[k]).map(([k, l]) => `${l} ${before[k].toLocaleString('vi-VN') || 'trống'} thành ${after[k].toLocaleString('vi-VN') || 'trống'}`).join(', '); }
    if (/\/(cancel|reject)$/.test(path)) return String(body.reason ?? '').slice(0, 300);
    if (path === '/api/settings') return Object.keys(body).map((k) => SETTING_NAMES[k] ?? k).join(', ');
    if (path.startsWith('/api/import/')) return `${body.rows?.length ?? 0} dòng`;
    if (path === '/api/shift/close') return `Đếm được ${amountOf(body.counted_cash, '').toLocaleString('vi-VN')}`;
    return '';
  }
  const TARGETS = [['orders', 'sales_docs', 'number'], ['quotes', 'sales_docs', 'number'], ['returns', 'sales_returns', 'number'], ['receipts', 'receipts', 'number'], ['shipments', 'shipments', 'number'], ['customers', 'customers', 'name'], ['items', 'items', 'name'],
    ['price-books', 'price_books', 'name'], ['warehouses', 'warehouses', 'name'], ['suppliers', 'suppliers', 'name'], ['documents', 'documents', 'number'], ['users', 'users', 'name']];
  const targetOf = (path, id) => { const t = TARGETS.find(([p]) => path.startsWith('/api/' + p)); return t ? one(id ? `SELECT ${t[2]} AS v FROM ${t[1]} WHERE id=?` : `SELECT ${t[2]} AS v FROM ${t[1]} ORDER BY rowid DESC LIMIT 1`, ...(id ? [id] : []))?.v ?? '' : ''; };
  const money = (path, id) => { const m = /^\/api\/(orders|quotes|returns|receipts)/.exec(path); if (!m) return ''; const t = { orders: 'sales_docs', quotes: 'sales_docs', returns: 'sales_returns', receipts: 'receipts' }[m[1]]; const v = one(id ? `SELECT ${t === 'receipts' ? 'amount' : 'total'} AS v FROM ${t} WHERE id=?` : `SELECT ${t === 'receipts' ? 'amount' : 'total'} AS v FROM ${t} ORDER BY rowid DESC LIMIT 1`, ...(id ? [id] : []))?.v; return v ? v.toLocaleString('vi-VN') : ''; };
  function audit(user, action, { event = '', target = '', detail = '', approved = '' } = {}) { run('INSERT INTO audit(at,user_id,user_name,action,event,target,detail,approved_by) VALUES (?,?,?,?,?,?,?,?)', now(), user.id, user.name, action, event, target, detail, approved); }
  function listAudit(params) {
    const where = ['1=1']; const args = []; const like = params.get('q')?.trim();
    if (params.get('user')) { where.push('user_name=?'); args.push(params.get('user')); }
    if (params.get('from')) { where.push('at>=?'); args.push(params.get('from')); } if (params.get('to')) { where.push('at<?'); args.push(params.get('to')); }
    if (params.get('approved')) where.push("approved_by<>''");
    if (like) { where.push('(target LIKE ? OR action LIKE ? OR detail LIKE ?)'); args.push(...Array(3).fill(`%${like}%`)); }
    return { rows: all(`SELECT * FROM audit WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, ...args, Math.min(1000, Number(params.get('limit')) || 100)), count: one(`SELECT count(*) AS n FROM audit WHERE ${where.join(' AND ')}`, ...args).n, users: all('SELECT DISTINCT user_name AS n FROM audit ORDER BY n').map((r) => r.n) };
  }

  // Cost and profit never leave the server for people who may not see them.
  const SECRET = new Set(['cost', 'unit_cost', 'current_cost', 'value', 'profit', 'stock_value', 'subtotal_cost']);
  function hideCost(v, key = '') {
    if (Array.isArray(v)) return v.map((x) => hideCost(x, key));
    if (!v || typeof v !== 'object') return v;
    const out = {}; for (const [k, x] of Object.entries(v)) if (!SECRET.has(k) || ['shipments', 'shipping'].includes(key)) out[k] = hideCost(x, ['shipments', 'shipping', 'rows'].includes(k) ? (k === 'rows' ? key : k) : ''); return out;
  }

  // ---------- one request ----------
  // user: from getUser()/person(). key: the same key sent twice runs once. approve: { username, password } of someone who may.
  function handle({ method, path, params = new URLSearchParams(), body = null, user, key = '', approve = null, ip = '' }) {
    if (!user) throw new HttpError(401, 'Đăng nhập để tiếp tục.');
    if (method === 'GET') { const out = read(path, params, user); return !user.can.includes('cost') && user.role !== 'owner' && typeof out.body === 'object' ? { ...out, body: hideCost(out.body, path.startsWith('/api/shipments') ? 'shipments' : '') } : out; }
    let m; const route = ROUTES.find((r) => r.method === method && (m = r.re.exec(path)));
    if (key) {
      if (!/^[\w-]{8,80}$/.test(key)) throw bad('Mã yêu cầu không hợp lệ.');
      const done = one('SELECT * FROM requests WHERE key=?', key);
      if (done) { if (done.user_id !== user.id || done.route !== `${method} ${path}`) throw bad('Mã yêu cầu đã được dùng.'); if (done.body === null) throw new HttpError(409, 'Yêu cầu này đã được lưu. Tải lại trang để xem.'); return { status: done.status, body: JSON.parse(done.body), replayed: true }; }
    }
    let approver = null; const refused = new Set();
    const demand = (perm, rule = perm) => { // the person themselves, or a manager who types their password
      if (may(user, rule) || (approver && may(approver, rule))) return;
      if (approve && !approver) {
        try { approver = person(checkPassword(approve.username, approve.password, ip)); } catch (error) { throw Object.assign(new HttpError(403, error.message), { need: perm }); }
        if (may(approver, rule)) return;
      }
      refused.add(perm); throw Object.assign(new HttpError(403, NEED[perm] ? `${NEED[perm]} cần người có quyền duyệt.` : 'Bạn không có quyền làm việc này.'), NEED[perm] && { need: perm });
    };
    const rule = route ? (typeof route.can === 'function' ? route.can(body ?? {}) : route.can) : '';
    demand(rule.split(/[|&]/).find((p) => NEED[p] && (rule === p || !user.can.includes(p))) ?? '', rule);
    const id = m?.[1]; const action = /^\/api\/\w[\w-]*\/[\w-]+\/\w/.test(path);
    const linked = /^\/api\/documents\/[\w-]+\/cancel$/.test(path) && one('SELECT 1 FROM order_issues WHERE document_id=?', id); if (linked) demand('cancel');
    for (const perm of needs({ method, path, action }, body ?? {}, user, id)) demand(perm);
    const shift = openShift(user); const takesMoney = [body?.pay ?? []].flat().some((p) => Number(p?.amount) > 0) || Boolean(body?.refund) || /^\/api\/(receipts|shipments\/[\w-]+\/cod)$/.test(path);
    if (config.shifts === 'required' && takesMoney && !shift) throw Object.assign(new HttpError(409, 'Mở ca trước khi thu chi tiền.'), { need: 'shift' });
    const before = method === 'PUT' && id ? one(path.startsWith('/api/items') ? 'SELECT price FROM items WHERE id=?' : path.startsWith('/api/customers') ? 'SELECT * FROM customers WHERE id=?' : 'SELECT ? AS id', id) : null;
    const gone = method === 'DELETE' ? targetOf(path, id) : ''; let logged = false; const label = typeof route?.label === 'function' ? route.label(body ?? {}) : route?.label;
    const parcel = method !== 'GET' && /^\/api\/shipments\/[\w-]+(\/status)?$/.test(path) ? one('SELECT order_id FROM shipments WHERE id=?', id)?.order_id : null; const owed = parcel ? owedOn(parcel) : 0;
    let target = '';
    sales.scope.shift = shift?.id ?? null;
    sales.hooks.commit = () => {
      if (logged) return; logged = true;
      if (!may(user, 'credit|stock') && /^\/api\/orders/.test(path) && leavesDebt(path, id)) demand('credit');
      if (parcel && !may(user, 'credit|stock') && owedOn(parcel) > owed) demand('credit'); // less cash on delivery means the customer owes it instead
      target = gone || targetOf(path, id);
      if (label) audit(user, label, { event: route.event, target, detail: [describe(path, body ?? {}, id, before), method === 'POST' && !action ? money(path, id) : ''].filter(Boolean).join(' · '), approved: approver?.name ?? '' });
      if (key) { run('INSERT INTO requests(key,user_id,route,at) VALUES (?,?,?,?)', key, user.id, `${method} ${path}`, Date.now()); }
    };
    let out;
    try { out = write(method, path, params, body ?? {}, user, id); } finally { sales.hooks.commit = null; sales.scope.shift = null; }
    if (!user.can.includes('cost') && user.role !== 'owner') out = { ...out, body: hideCost(out.body, path.startsWith('/api/shipments') ? 'shipments' : '') };
    if (key && logged) { run('UPDATE requests SET status=?, body=? WHERE key=?', out.status, JSON.stringify(out.body), key); if (Math.random() < .02) run('DELETE FROM requests WHERE at<?', Date.now() - 3 * 864e5); }
    if (route?.event && !out.dry) try { onEvent?.({ type: route.event, target, user: { id: user.id, name: user.name }, path, data: out.body }); } catch (error) { console.error(error); } // a listener must not undo a saved sale
    return out;
  }
  function read(path, params, user) {
    let m; const route = ROUTES.find((r) => r.method === 'GET' && (m = r.re.exec(path)));
    if (path === '/api/me') return ok(200, { user, shift: shiftView(openShift(user)) ?? null });
    if (!may(user, route?.can)) throw new HttpError(403, 'Bạn không có quyền xem phần này.');
    if (path === '/api/users') return ok(200, listUsers());
    if (path === '/api/audit') return ok(200, listAudit(params));
    if (path === '/api/shift') return ok(200, shiftView(openShift(user)) ?? null);
    if (path === '/api/shifts') return ok(200, all('SELECT id FROM shifts ORDER BY opened_at DESC LIMIT 200').map((s) => shiftView(one('SELECT * FROM shifts WHERE id=?', s.id))));
    return sales.handle('GET', path, params, null);
  }
  function write(method, path, params, body, user, id) {
    if (path === '/api/users') return ok(201, { id: tx(() => saveUser(body, null, user)) });
    if (/^\/api\/users\//.test(path)) return ok(200, { id: tx(() => saveUser(body, id, user)) });
    if (path === '/api/roles') { tx(() => saveRoles(body)); return ok(200, listUsers()); }
    if (path === '/api/settings') { tx(() => saveSettings(body)); return ok(200, publicConfig(user)); }
    if (path.startsWith('/api/import/')) return importer.run(path.split('/').at(-1), body);
    if (/^\/api\/shift\/(open|move|close)$/.test(path)) { const shiftId = tx(() => shiftAction(path.split('/').at(-1), body, user)); return ok(200, shiftView(one('SELECT * FROM shifts WHERE id=?', shiftId))); }
    if (path === '/api/demo/reset') { tx(() => { run('DELETE FROM shifts'); run('DELETE FROM requests'); }); for (const k of Object.keys(stored)) delete stored[k]; run('DELETE FROM settings'); loadRoles(); for (const k of Object.keys(config)) delete config[k]; Object.assign(config, structuredClone({ ...DEFAULTS, ...file })); const out = sales.handle(method, path, params, body); run('DELETE FROM users'); demoPeople(); staffList(); return out; }
    return sales.handle(method, path, params, body);
  }

  // What the screens get. Before signing in only the look of the login page.
  function publicConfig(user) {
    const base = { brand: config.brand, labels: config.labels, currency: config.currency, demo: { enabled: demoEnabled } };
    if (!user) return base;
    const { demo, roles: _, ...rest } = config;
    return { ...rest, ...base, showProfit: config.showProfit && may(user, 'cost'), staff: stored.salespeople ?? file.salespeople ?? [], user, roles: roles.map(({ id, label }) => ({ id, label })) };
  }
  const setup = { needed: () => !one('SELECT 1 FROM users LIMIT 1') };
  function firstRun(data) {
    if (!setup.needed()) throw bad('Cửa hàng đã được thiết lập.');
    return tx(() => {
      const id = saveUser({ username: data.username, name: data.name, password: data.password, role: 'owner' });
      if (data.shop?.trim()) saveSettings({ brand: { name: data.shop.trim().slice(0, 60) }, company: { name: data.shop.trim().slice(0, 160) } });
      const u = getUser(id); audit(u, 'Thiết lập cửa hàng', { event: 'setup' }); return u;
    });
  }
  // The demo has one person per role and lets the visitor look at the shop as each of them.
  function demoPeople() {
    if (!demoEnabled || !setup.needed()) return;
    tx(() => { for (const [username, name, role] of file.demo?.users ?? [['chu', 'Chủ cửa hàng', 'owner'], ['quanly', 'Quản lý', 'manager'], ['thungan', 'Thu ngân', 'cashier'], ['thukho', 'Thủ kho', 'stock']]) run('INSERT INTO users(id,username,name,role,created_at) VALUES (?,?,?,?,?)', 'demo-' + role, username, name, role, now()); });
  }
  demoPeople(); staffList();
  const demoUser = (role) => demoEnabled ? getUser('demo-' + (roleOf(role) ? role : 'owner')) ?? getUser('demo-owner') : null;
  function changePassword(user, data, ip) {
    let u; try { u = checkPassword(user.username, data.current, ip); } catch (error) { throw error.status === 401 ? bad('Mật khẩu hiện tại không đúng.') : error; } // 401 would mean signed out
    saveUser({ password: data.password }, u.id, { role: 'owner' }); audit(user, 'Đổi mật khẩu', { event: 'user.changed', target: user.name });
  }
  return { handle, sales, config, publicConfig, getUser, person, login, saveUser, changePassword, onSignOut, demoUser, setupNeeded: setup.needed, firstRun, audit, one, all, run, tx };
}
