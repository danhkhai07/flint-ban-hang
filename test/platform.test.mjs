import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPlatform } from '../platform.js';
import { createModule } from '../module.mjs';
import { readNumber } from '../import.js';
import { transferPayload, crc16 } from '../src/transfer.js';

const json = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const { demo, walkInCustomer, ...config } = json('test/config.json'); const seed = json('seed/demo.json');
const passwords = { hash: (p) => 'h' + p, verify: (p, s) => s === 'h' + p, dummy: '-' };
const refused = (fn, status, re, need) => assert.throws(fn, (e) => { assert.equal(e.status, status, e.message); if (re) assert.match(e.message, re); if (need !== undefined) assert.equal(e.need, need); return true; });
const allow = (username) => ({ username, password: 'matkhau-' + username });

function shop(over = {}, options = {}) {
  const events = []; const db = options.db ?? new DatabaseSync(':memory:');
  const app = createPlatform({ db, config: { ...config, ...over }, passwords, onEvent: (e) => events.push(e) });
  const users = {}; for (const [name, role] of [['chu', 'owner'], ['ql', 'manager'], ['tn', 'cashier'], ['kho', 'stock']]) users[name] = app.getUser(app.saveUser({ username: name + '1', name, role, password: 'matkhau-' + name + '1' }));
  const as = (name) => (method, url, body = {}, more = {}) => { const u = new URL(url, 'http://x'); return app.handle({ method, path: u.pathname, params: u.searchParams, body, user: app.getUser(users[name].id), ...more }).body; };
  const [chu, ql, tn, kho] = ['chu', 'ql', 'tn', 'kho'].map(as);
  const A = chu('POST', '/api/items', { name: 'A', unit: 'Cái', price: 100000 }).id; const B = chu('POST', '/api/items', { name: 'B', unit: 'Cái', price: 20000 }).id;
  const wh = chu('GET', '/api/warehouses')[0].id; const sup = chu('POST', '/api/suppliers', { name: 'NCC' }).id;
  chu('POST', '/api/documents', { type: 'receipt', warehouse_id: wh, supplier_id: sup, complete: true, lines: [{ item_id: A, qty: 10, unit_cost: 60000 }, { item_id: B, qty: 100, unit_cost: 5000 }] });
  const customer = chu('POST', '/api/customers', { name: 'Khách A' }).id;
  const sale = (more = {}) => ({ customer_id: customer, warehouse_id: wh, action: 'deliver', lines: [{ item_id: A, qty: 1, unit_price: 100000 }], pay: { amount: 100000 }, ...more });
  return { app, db, users, events, chu, ql, tn, kho, A, B, wh, sup, customer, sale };
}

test('each role only reaches its own pages and actions', () => {
  const s = shop();
  assert.equal(s.tn('POST', '/api/orders', s.sale()).payment, 'paid');
  refused(() => s.kho('POST', '/api/orders', s.sale()), 403); refused(() => s.tn('GET', '/api/sales/overview'), 403); refused(() => s.tn('GET', '/api/orders.csv'), 403);
  refused(() => s.tn('POST', '/api/documents', { type: 'count' }), 403); refused(() => s.tn('PUT', '/api/items/' + s.A, { price: 1 }), 403); refused(() => s.kho('GET', '/api/customers'), 403);
  refused(() => s.ql('GET', '/api/users'), 403); refused(() => s.ql('PUT', '/api/settings', { shifts: 'off' }), 403); refused(() => s.ql('GET', '/api/audit'), 403);
  refused(() => s.ql('POST', '/api/not-listed'), 403); refused(() => s.app.handle({ method: 'GET', path: '/api/orders', user: null }), 401);
  assert.ok(s.chu('GET', '/api/sales/overview')); assert.ok(s.kho('GET', '/api/orders').rows);
});

test('cost and profit never reach people who may not see them', () => {
  const s = shop(); const o = s.tn('POST', '/api/orders', s.sale());
  const text = JSON.stringify([o, s.tn('GET', '/api/orders'), s.tn('GET', '/api/orders/' + o.id), s.tn('GET', '/api/items'), s.tn('GET', '/api/items/' + s.A), s.tn('GET', '/api/stock'), s.tn('GET', '/api/sales/stock'), s.tn('GET', '/api/customers/' + s.customer)]);
  assert.doesNotMatch(text, /cost|profit|60000/); assert.match(JSON.stringify(s.chu('GET', '/api/orders/' + o.id)), /60000/);
  assert.equal(s.app.publicConfig(s.users.tn).showProfit, false);
});

test('a price below what the role may give needs a manager', () => {
  const s = shop(); const low = s.sale({ lines: [{ item_id: s.A, qty: 1, unit_price: 80000 }], pay: { amount: 80000 } });
  s.tn('POST', '/api/orders', s.sale({ discount: 5000, pay: { amount: 95000 } }));
  refused(() => s.tn('POST', '/api/orders', s.sale({ discount: 6000, pay: { amount: 94000 } })), 403, /duyệt/, 'price');
  refused(() => s.tn('POST', '/api/orders', low), 403, null, 'price'); refused(() => s.tn('POST', '/api/quotes', low), 403, null, 'price');
  refused(() => s.tn('POST', '/api/orders', low, { approve: { username: 'ql1', password: 'sai' } }), 403, /không đúng/, 'price');
  refused(() => s.tn('POST', '/api/orders', low, { approve: allow('kho1') }), 403, null, 'price');
  const o = s.tn('POST', '/api/orders', low, { approve: allow('ql1') }); assert.equal(o.total, 80000);
  const log = s.chu('GET', '/api/audit?approved=1').rows; assert.equal(log.length, 1); assert.equal(log[0].approved_by, 'ql'); assert.equal(log[0].target, o.number); assert.equal(log[0].user_name, 'tn');
  assert.equal(s.ql('POST', '/api/orders', low).total, 80000);
  // An order a manager priced can still be edited by the cashier without lowering it further.
  const draft = s.ql('POST', '/api/orders', { ...low, action: 'draft', pay: null }); const same = { ...low, action: 'draft', pay: null, rev: draft.rev };
  s.tn('PUT', '/api/orders/' + draft.id, { ...same, note: 'x' }); refused(() => s.tn('PUT', '/api/orders/' + draft.id, { ...same, rev: undefined, discount: 9000 }), 403, null, 'price');
});

test('credit, cancelling, refunds and customer limits need the right', () => {
  const s = shop({ roles: [{ id: 'cashier', label: 'Thu ngân', can: ['sell', 'money'], maxDiscount: 0 }, { id: 'manager', label: 'Quản lý', can: ['sell', 'credit', 'cancel', 'refund', 'customers'], maxDiscount: 0 }, { id: 'stock', label: 'Kho', can: ['stock'], maxDiscount: 0 }] });
  refused(() => s.tn('POST', '/api/orders', s.sale({ pay: { amount: 50000 } })), 403, null, 'credit');
  assert.equal(s.chu('GET', '/api/orders').count, 0, 'nothing of the refused sale stays'); assert.equal(s.chu('GET', '/api/stock').find((r) => r.id === s.A).qty, 10);
  const o = s.tn('POST', '/api/orders', s.sale({ pay: { amount: 50000 } }), { approve: allow('ql1') }); assert.equal(o.outstanding, 50000);
  refused(() => s.tn('POST', `/api/orders/${o.id}/cancel`, { reason: 'x' }), 403, null, 'cancel');
  refused(() => s.tn('POST', '/api/receipts', { kind: 'refund', customer_id: s.customer, amount: 1 }), 403, null, 'refund');
  refused(() => s.tn('PUT', '/api/customers/' + s.customer, { name: 'Khách A', credit_limit: 5 }), 403, null, 'customers');
  const c = s.tn('GET', '/api/customers/' + s.customer); s.tn('PUT', '/api/customers/' + s.customer, { ...c, phone: '0900' });
});

test('the same request sent twice is saved once', () => {
  const s = shop(); const key = 'abcd-1234-efgh'; const a = s.tn('POST', '/api/orders', s.sale(), { key }); const b = s.tn('POST', '/api/orders', s.sale(), { key });
  assert.deepEqual(b, JSON.parse(JSON.stringify(a))); assert.equal(s.chu('GET', '/api/orders').count, 1);
  refused(() => s.ql('POST', '/api/orders', s.sale(), { key }), 400);
  refused(() => s.tn('POST', '/api/orders', s.sale({ lines: [{ item_id: s.A, qty: 99, unit_price: 100000 }] }), { key: 'second-key-1' }), 400);
  assert.equal(s.tn('POST', '/api/orders', s.sale(), { key: 'second-key-1' }).payment, 'paid', 'a failed try can be repeated with the same key');
  assert.equal(s.events.filter((e) => e.type === 'order.created').length, 2);
});

test('two people editing one order: the second is told', () => {
  const s = shop(); const o = s.tn('POST', '/api/orders', s.sale({ action: 'draft', pay: null })); const body = { ...s.sale({ action: 'draft', pay: null }), rev: o.rev };
  s.ql('PUT', '/api/orders/' + o.id, { ...body, note: 'một' }); refused(() => s.tn('PUT', '/api/orders/' + o.id, { ...body, note: 'hai' }), 409);
  assert.equal(s.chu('GET', '/api/orders/' + o.id).note, 'một');
});

test('several payment methods and a shift count add up', () => {
  const s = shop({ shifts: 'required' }); const pay = [{ method: 'Tiền mặt', amount: 30000 }, { method: 'Chuyển khoản', amount: 70000 }];
  refused(() => s.tn('POST', '/api/orders', s.sale({ pay })), 409, /Mở ca/, 'shift');
  s.tn('POST', '/api/shift/open', { opening_cash: 500000 }); refused(() => s.tn('POST', '/api/shift/open', {}), 400);
  const o = s.tn('POST', '/api/orders', s.sale({ pay })); assert.equal(o.payment, 'paid');
  s.tn('POST', '/api/shift/move', { kind: 'out', amount: 20000, reason: 'Mua nước' });
  let sh = s.tn('GET', '/api/shift'); assert.equal(sh.expected, 510000); assert.equal(sh.collected, 100000);
  s.chu('POST', '/api/shift/open', {}); assert.equal(s.chu('GET', '/api/shift').expected, 0, 'each person has their own drawer');
  sh = s.tn('POST', '/api/shift/close', { counted_cash: 505000 }); assert.equal(sh.expected_cash, 510000); assert.equal(sh.counted_cash, 505000);
  assert.equal(s.tn('GET', '/api/shift'), null); assert.equal(s.ql('GET', '/api/shifts').length, 2);
});

test('settings are checked, take effect and survive a restart', () => {
  const s = shop(); s.chu('PUT', '/api/settings', { brand: { name: 'Shop X' }, taxRates: [0, 8], shifts: 'off' });
  refused(() => s.chu('PUT', '/api/settings', { brand: { accent: 'red' } }), 400); refused(() => s.chu('PUT', '/api/settings', { demo: { enabled: true } }), 400); refused(() => s.chu('PUT', '/api/settings', { defaultTaxRate: 10 }), 400);
  refused(() => s.chu('PUT', '/api/settings', { customerGroups: [{ id: 'other', label: 'Khác', discount: 0 }] }), 400, /đang có khách/);
  const again = createPlatform({ db: s.db, config, passwords }); const c = again.publicConfig(again.getUser(s.users.chu.id));
  assert.equal(c.brand.name, 'Shop X'); assert.equal(c.brand.accent, config.brand.accent); assert.equal(c.shifts, 'off'); assert.deepEqual(c.taxRates, [0, 8]);
  assert.equal(again.publicConfig(null).company, undefined, 'nothing about the shop before signing in');
});

test('accounts: last owner, roles in use, throttled passwords', () => {
  const s = shop(); const id = s.users.chu.id;
  refused(() => s.chu('PUT', '/api/users/' + id, { active: false }), 400, /ít nhất một/); refused(() => s.chu('POST', '/api/users', { username: 'tn1', name: 'x', role: 'cashier', password: '12345678' }), 400); refused(() => s.chu('POST', '/api/users', { username: 'moi', name: 'x', role: 'cashier', password: '123' }), 400);
  const { roles } = s.chu('GET', '/api/users'); refused(() => s.chu('PUT', '/api/roles', { roles: roles.filter((r) => r.id !== 'cashier') }), 400, /đang giữ vai trò/);
  s.chu('PUT', '/api/roles', { roles: roles.map((r) => r.id === 'cashier' ? { ...r, can: [...r.can, 'reports', 'users'] } : r) });
  assert.ok(s.tn('GET', '/api/sales/overview')); refused(() => s.tn('GET', '/api/users'), 403);
  assert.doesNotMatch(JSON.stringify(s.chu('GET', '/api/users')), /matkhau|verifier/);
  for (let i = 0; i < 5; i++) refused(() => s.app.login('tn1', 'sai', '1.1.1.1'), 401); refused(() => s.app.login('tn1', 'matkhau-tn1', '1.1.1.1'), 429); assert.ok(s.app.login('tn1', 'matkhau-tn1', '2.2.2.2'));
  refused(() => s.app.changePassword(s.users.ql, { current: 'sai', password: 'moi-moi-moi' }), 400);
});

test('lists from Excel: dry run changes nothing, second run updates', () => {
  const s = shop(); const rows = [{ code: 'X1', name: 'Bóng đèn', price: '1.250.000', cost: '900000', qty: '12', unit: 'Cái' }, { code: 'X2', name: 'Dây', price: 'abc' }, { code: 'X1', name: 'Trùng' }];
  const dry = s.chu('POST', '/api/import/items', { rows, dry: true }); assert.equal(dry.created, 1); assert.deepEqual(dry.errors.map((e) => e.row), [1, 2]); assert.equal(s.chu('GET', '/api/items').length ?? s.chu('GET', '/api/items').rows.length, 2);
  refused(() => s.chu('POST', '/api/import/items', { rows }), 400); s.chu('POST', '/api/import/items', { rows, skip_errors: true });
  const x = s.chu('GET', '/api/stock').find((r) => r.code === 'X1'); assert.equal(x.qty, 12); assert.equal(x.cost, 900000); assert.equal(x.price, 1250000);
  const again = s.chu('POST', '/api/import/items', { rows: [{ code: 'X1', price: 1300000, qty: 50 }] }); assert.equal(again.updated, 1); assert.equal(again.kept_stock, 1); assert.equal(s.chu('GET', '/api/stock').find((r) => r.code === 'X1').qty, 12);
  s.chu('POST', '/api/import/customers', { rows: [{ name: 'Chị Lan', phone: '0901', opening_receivable: '500.000' }] }); assert.equal(s.chu('GET', '/api/customers').find((c) => c.name === 'Chị Lan').receivable, 500000);
  assert.deepEqual(['1.250.000', '1,250,000', '12,5', '12.500 đ', '', 'x'].map(readNumber), [1250000, 1250000, 12.5, 12500, undefined, NaN]);
});

test('transfer QR follows the published VietQR layout', () => {
  assert.equal(crc16('123456789'), '29B1');
  const p = transferPayload({ bin: '970436', account: '0123456789', amount: 150000, content: 'TT đơn 12' });
  assert.match(p, /^00020101021238/); assert.match(p, /0010A000000727/); assert.match(p, /54061500005802VN/); assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

// ---------- over HTTP ----------
async function serve(options, wrap = (h) => h) {
  const dir = mkdtempSync(join(tmpdir(), 'banhang-')); const m = createModule({ db: join(dir, 'a.sqlite'), config: { ...config }, log: { error() {} }, ...options });
  const server = createServer(wrap(m.handler)); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}`;
  const browser = () => { let cookie = ''; return async (method, path, body, headers = {}) => { const r = await fetch(url + path, { method, headers: { ...(cookie && { cookie }), 'content-type': 'application/json', ...headers }, ...(body && { body: JSON.stringify(body) }) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const text = await r.text(); return { status: r.status, headers: r.headers, cookie: c, text, body: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }; }; };
  return { m, dir, url, browser, stop: () => { server.close(); server.closeAllConnections(); m.close(); rmSync(dir, { recursive: true }); } };
}

test('first run, sign in, sign out, password change, backup', async (t) => {
  const s = await serve(); t.after(s.stop); const a = s.browser();
  assert.equal((await a('GET', '/api/health')).body.ok, true); assert.equal((await a('GET', '/api/config')).body.auth.setup, true); assert.equal((await a('GET', '/api/orders')).status, 401);
  const owner = { shop: 'Shop thật', name: 'Chủ', username: 'chu', password: 'mat-khau-1' };
  assert.equal((await a('POST', '/api/setup', { ...owner, code: 'sai' })).status, 403); const made = await a('POST', '/api/setup', { ...owner, code: s.m.setupCode() }); assert.equal(made.status, 201); assert.match(made.cookie, /HttpOnly; SameSite=Lax/);
  assert.equal((await a('POST', '/api/setup', { ...owner, code: '' })).status >= 400, true);
  const c = (await a('GET', '/api/config')).body; assert.equal(c.brand.name, 'Shop thật'); assert.equal(c.user.role, 'owner'); assert.equal((await a('GET', '/api/warehouses')).body.length, 1);
  const b = s.browser(); assert.equal((await b('POST', '/api/login', { username: 'chu', password: 'sai' })).status, 401); assert.equal((await b('POST', '/api/login', { username: 'CHU', password: 'mat-khau-1' })).status, 200); assert.equal((await b('GET', '/api/orders')).status, 200);
  assert.equal((await a('POST', '/api/me/password', { current: 'sai', password: 'mat-khau-2' })).status, 400); assert.equal((await a('POST', '/api/me/password', { current: 'mat-khau-1', password: 'mat-khau-2' })).status, 200);
  assert.equal((await a('GET', '/api/orders')).status, 200); assert.equal((await b('GET', '/api/orders')).status, 401, 'other devices are signed out');
  assert.equal((await a('POST', '/api/customers', { name: 'X' }, { origin: 'http://evil.example' })).status, 403); assert.equal((await a('POST', '/api/demo/reset', {})).status >= 400, true);
  const list = (await a('POST', '/api/backups', {})).body; assert.equal(list.length, 1); assert.equal(readdirSync(join(s.dir, 'backups')).length, 1);
  assert.match((await a('GET', '/api/backups/' + list[0].name)).text, /^SQLite format 3/); assert.equal((await b('GET', '/api/backups/' + list[0].name)).status, 401);
  assert.equal((await a('POST', '/api/logout', {})).status, 200); assert.equal((await a('GET', '/api/orders')).status, 401);
});

test('mounted in another web app under a path, with its own sign-in', async (t) => {
  const people = { an: { id: 7, name: 'An', role: 'cashier' }, la: { id: 8, name: 'La', role: 'unknown' } }; const events = [];
  const s = await serve({ base: '/ban-hang', user: (req) => people[req.headers['x-user']] ?? null, onEvent: (e) => events.push(e) }, (h) => (req, res) => h(req, res, () => res.end('trang chính'))); t.after(s.stop); const a = s.browser();
  assert.equal((await a('GET', '/')).text, 'trang chính'); assert.equal((await a('GET', '/ban-hangkhac')).text, 'trang chính'); const page = (await a('GET', '/ban-hang/don-hang')).text;
  if (existsSync(new URL('../dist/index.html', import.meta.url))) assert.match(page, /<base href="\/ban-hang\/"/); else assert.match(page, /npm run build/); // tests also run before the first build
  assert.equal((await a('GET', '/ban-hang/api/config')).body.auth.mode, 'host'); assert.equal((await a('GET', '/ban-hang/api/customers')).status, 401);
  const an = { 'x-user': 'an' }; assert.equal((await a('GET', '/ban-hang/api/customers', null, an)).status, 200); assert.equal((await a('POST', '/ban-hang/api/customers', { name: 'K' }, an)).status, 201); assert.equal((await a('GET', '/ban-hang/api/audit', null, an)).status, 403);
  assert.equal((await a('GET', '/ban-hang/api/customers', null, { 'x-user': 'la' })).status, 403); assert.deepEqual(events.map((e) => [e.type, e.target, e.user.name]), [['customer.created', 'K', 'An']]);
});

test('the demo shows the shop as each role', async (t) => {
  const s = await serve({ config: json('test/config.json') }); t.after(s.stop); const a = s.browser();
  assert.equal((await a('GET', '/api/config')).body.user.role, 'owner'); assert.equal((await a('GET', '/api/audit', null, { 'x-demo-role': 'cashier' })).status, 403); assert.equal((await a('POST', '/api/demo/reset', {})).status, 200);
});
