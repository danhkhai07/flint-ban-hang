// Regressions found in the review of December 2026, and a long random run that compares every derived number with a fresh count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSales } from '../sales.js';
import { createPlatform } from '../platform.js';
import { readNumber } from '../import.js';

const { demo, walkInCustomer, ...config } = JSON.parse(readFileSync(new URL('config.json', import.meta.url)));
const passwords = { hash: (p) => 'h' + p, verify: (p, s) => s === 'h' + p, dummy: '-' }; const [CASH, BANK] = config.paymentMethods;
const refused = (fn, status, re) => assert.throws(fn, (e) => (e.status === status && (!re || re.test(e.message))) || assert.fail(`unexpected: ${e.status} ${e.message}`));
const caller = (handle) => { const call = (method, url, body = {}) => { const u = new URL(url, 'http://x'); return handle({ method, path: u.pathname, params: u.searchParams, body }).body; }; return { call, get: (u) => call('GET', u), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b) }; };

function shop(over = {}) {
  const db = new DatabaseSync(':memory:'); const cfg = { ...config, ...over }; const engine = createSales({ db, config: cfg, seed: null, demoEnabled: false });
  const s = { db, cfg, engine, ...caller((r) => engine.handle(r.method, r.path, r.params, r.body)) };
  s.wh = s.post('/api/warehouses', { name: 'Kho' }).id; s.wh2 = s.post('/api/warehouses', { name: 'Kho 2' }).id; [s.A, s.B, s.C] = [100, 10, 33].map((price, i) => s.post('/api/items', { name: 'ABC'[i], unit: 'Cái', price }).id);
  s.sup = s.post('/api/suppliers', { name: 'NCC' }).id; s.receive = (qty, cost) => s.post('/api/documents', { type: 'receipt', warehouse_id: s.wh, supplier_id: s.sup, complete: true, lines: [s.A, s.B, s.C].map((item_id) => ({ item_id, qty, unit_cost: cost })) });
  s.receive(100, 60); s.customer = s.post('/api/customers', { name: 'Khách' }).id;
  s.order = (o = {}) => s.post('/api/orders', { customer_id: s.customer, warehouse_id: s.wh, action: 'deliver', lines: [{ item_id: s.A, qty: 5, unit_price: 100 }], ...o }); s.account = () => s.get('/api/customers/' + s.customer);
  return s;
}
function staffed(over = {}) {
  const app = createPlatform({ db: new DatabaseSync(':memory:'), config: { ...config, ...over }, passwords });
  const as = (role) => { const u = app.getUser(app.saveUser({ username: role + '1', name: role, role, password: 'matkhau-' + role })); return caller((r) => app.handle({ ...r, user: app.getUser(u.id) })); };
  const s = { app, boss: as('owner'), till: as('cashier'), manager: as('manager') }; s.wh = s.boss.get('/api/warehouses')[0].id; s.A = s.boss.post('/api/items', { name: 'A', unit: 'Cái', price: 100000 }).id;
  s.sup = s.boss.post('/api/suppliers', { name: 'NCC' }).id; s.boss.post('/api/documents', { type: 'receipt', warehouse_id: s.wh, supplier_id: s.sup, complete: true, lines: [{ item_id: s.A, qty: 100, unit_cost: 60000 }] });
  s.customer = s.boss.post('/api/customers', { name: 'Khách' }).id; s.sale = (more = {}) => ({ customer_id: s.customer, warehouse_id: s.wh, action: 'draft', lines: [{ item_id: s.A, qty: 1, unit_price: 100000 }], ...more });
  return s;
}

test('a customer at the credit limit can still buy when they pay at the till', () => {
  const s = shop({ creditLimit: 'block' }); s.put('/api/customers/' + s.customer, { name: 'Khách', credit_limit: 400 });
  assert.equal(s.order({ pay: { amount: 500 } }).payment, 'paid'); assert.equal(s.order({ pay: { amount: 100 } }).outstanding, 400); refused(() => s.order({ pay: { amount: 499 } }), 400, /Vượt hạn mức/); assert.equal(s.get('/api/orders').count, 2);
  const o = s.order({ action: 'confirm' }); refused(() => s.post(`/api/orders/${o.id}/deliver`), 400, /Vượt hạn mức/);
});
test('the statement of a customer with many receipts still ends at what they owe', () => {
  const s = shop({}); s.receive(3000, 60); for (let i = 0; i < 520; i++) s.order({ lines: [{ item_id: s.A, qty: 1, unit_price: 100 }], pay: { amount: i % 2 ? 100 : 90 } });
  const c = s.account(); assert.equal(c.receivable, 2600); assert.equal(c.statement[0].balance, 2600); assert.equal(c.statement.length, 1040); assert.equal(c.receipts.length, 500);
});
test('an order keeps its seller and channel after that person leaves', () => {
  const s = shop({ salespeople: ['An', 'Bình'], channels: ['Shopee'] }); const o = s.order({ action: 'draft', salesperson: 'An', channel: 'Shopee' }); s.cfg.salespeople = ['Bình']; s.cfg.channels = ['Zalo'];
  const same = s.put('/api/orders/' + o.id, { ...o, note: 'x' }); assert.equal(same.salesperson, 'An'); assert.equal(same.channel, 'Shopee'); assert.equal(s.order({ salesperson: 'An' }).salesperson, '', 'but new orders cannot use the name');
  s.cfg.salespeople = ['An']; const q = s.post('/api/quotes', { customer_id: s.customer, warehouse_id: s.wh, salesperson: 'An', lines: [{ item_id: s.A, qty: 1, unit_price: 1 }] }); s.cfg.salespeople = []; assert.equal(s.post(`/api/quotes/${q.id}/convert`).salesperson, 'An');
});
test('a delivery that fails does not leave the shipping fee as a debt', () => {
  const s = shop(); const to = { recipient: 'A', phone: '1', address: 'x' }; const o = s.order({ tax_rate: 10, fee: 30, ship: { ...to, cod: 580 } }); assert.equal(o.total, 580);
  for (const status of ['shipping', 'failed', 'returned']) s.post(`/api/shipments/${o.shipments[0].id}/status`, { status });
  const back = s.get('/api/orders/' + o.id); assert.equal(back.net, 0); assert.equal(back.revenue, 0); assert.equal(back.cost, 0); assert.equal(back.payment, 'paid'); assert.equal(s.account().receivable, 0);
  const kept = s.order({ fee: 30 }); s.post('/api/returns', { order_id: kept.id, reason: 'x', lines: [{ item_id: s.A, qty: 5 }] }); assert.equal(s.account().receivable, 30, 'goods brought back later: the delivery did happen');
});
test('an unknown way of paying is refused, not booked as cash', () => { const s = shop(); refused(() => s.order({ pay: { amount: 500, method: 'Ví lạ' } }), 400, /thanh toán/); assert.equal(s.get('/api/orders').count, 0); assert.equal(s.order({ pay: { amount: 500 } }).receipts[0].method, CASH); });
test('cancelling a return takes its cost out of the average again', () => {
  const s = shop(); const o = s.order({ lines: [{ item_id: s.A, qty: 100, unit_price: 100 }] }); s.receive(100, 100); const cost = () => s.get('/api/items/' + s.A).cost; assert.equal(cost(), 100);
  const r = s.post('/api/returns', { order_id: o.id, reason: 'x', lines: [{ item_id: s.A, qty: 100 }] }); assert.equal(cost(), 80); s.post(`/api/returns/${r.id}/cancel`); assert.equal(cost(), 100);
});
test('money still to refund is not counted twice', () => {
  const s = shop(); const o = s.order({ pay: { amount: 500 } }); for (const qty of [1, 2]) s.post('/api/returns', { order_id: o.id, reason: 'x', lines: [{ item_id: s.A, qty }] }); assert.equal(s.get('/api/returns').pending, 300);
  s.order({ lines: [{ item_id: s.A, qty: 2, unit_price: 100 }] }); assert.equal(s.account().credit, 100); assert.equal(s.get('/api/returns').pending, 100);
});
test('a cashier cannot lower a price step by step', () => {
  const s = staffed(); let o = s.till.post('/api/orders', s.sale({ lines: [{ item_id: s.A, qty: 1, unit_price: 95000 }] }));
  refused(() => s.till.put('/api/orders/' + o.id, s.sale({ lines: [{ item_id: s.A, qty: 1, unit_price: 90500 }] })), 403); refused(() => s.till.put('/api/orders/' + o.id, s.sale({ discount: 4000, lines: [{ item_id: s.A, qty: 1, unit_price: 95000 }] })), 403);
  o = s.manager.post('/api/orders', s.sale({ discount: 500000, lines: [{ item_id: s.A, qty: 10, unit_price: 100000 }] })); const line = (qty) => [{ item_id: s.A, qty, unit_price: 100000 }];
  s.till.put('/api/orders/' + o.id, s.sale({ discount: 450000, lines: line(9) })); refused(() => s.till.put('/api/orders/' + o.id, s.sale({ discount: 450000, lines: line(5) })), 403);
});
test('a cashier without the right to give credit cannot do it through the cash on delivery', () => {
  const s = staffed({ roles: [{ id: 'cashier', label: 'Thu ngân', can: ['sell', 'money'], maxDiscount: 0 }, { id: 'manager', label: 'Quản lý', can: ['sell', 'credit'], maxDiscount: 0 }] }); const ship = { recipient: 'A', phone: '1', address: 'x', cod: 100000 };
  const o = s.till.post('/api/orders', s.sale({ action: 'deliver', ship })); const url = '/api/shipments/' + o.shipments[0].id;
  s.till.put(url, { ...ship, tracking: 'GHN1' }); refused(() => s.till.put(url, { ...ship, cod: 0 }), 403); refused(() => s.till.post(url + '/status', { status: 'cancelled' }), 403); assert.equal(s.till.get(url).cod, 100000); assert.equal(s.till.get(url).status, 'pending');
  s.manager.put(url, { ...ship, cod: 0 }); s.till.put(url, { ...ship, cod: 0, note: 'nợ đã được duyệt' }); s.till.post(url + '/status', { status: 'shipping' });
});
test('supplier payments: cancelling one needs the right to cancel', () => {
  const s = staffed(); s.manager.post(`/api/suppliers/${s.sup}/payments`, { amount: 1000 }); const p = s.boss.get('/api/suppliers/' + s.sup).payments[0]; refused(() => s.till.post(`/api/suppliers/${s.sup}/payments/${p.id}/cancel`), 403);
  s.manager.post(`/api/suppliers/${s.sup}/payments/${p.id}/cancel`); assert.equal(s.boss.get('/api/suppliers/' + s.sup).payable, 6000000); assert.equal(s.boss.get('/api/audit').rows[0].action, 'Hủy khoản trả nhà cung cấp');
});
test('numbers from Excel: fractions and mixed separators', () => {
  assert.deepEqual(['0,125', '0.500', '1.250,500', '1,250.500', '1.250.000,5', '-0,125', '1.250', '12.500.000', '100.000'].map(readNumber), [.125, .5, 1250.5, 1250.5, 1250000.5, -.125, 1250, 12500000, 100000]);
});

// ---------- random run ----------
function verify(s) {
  const kept = s.engine.books(); const fresh = createSales({ db: s.db, config: s.cfg, seed: null, demoEnabled: false }).books();
  assert.deepEqual([...kept.accounts].sort(), [...fresh.accounts].sort()); const strip = (m) => [...m].map(([id, o]) => [id, o.paid, o.billed, o.net, o.outstanding, o.stage, o.revenue, o.cost]).sort(); assert.deepEqual(strip(kept.orders), strip(fresh.orders));
  for (const [id, a] of kept.accounts) {
    const g = a.aging; assert.equal(a.receivable, g.opening + g.current + g.d30 + g.d60 + g.over - a.deposits - a.credit); const c = s.get('/api/customers/' + id); assert.equal(c.statement[0]?.balance ?? c.opening_receivable, a.receivable);
  }
  for (const o of kept.orders.values()) { assert.ok(o.net >= 0 && o.paid >= 0 && o.outstanding >= 0, o.number); for (const [item, n] of o.returned) assert.ok(n <= o.delivered.get(item)); }
  for (const b of s.engine.all('SELECT b.qty, (SELECT sum(delta) FROM ledger l WHERE l.item_id=b.item_id AND l.warehouse_id=b.warehouse_id) AS moved FROM balances b')) assert.ok(b.qty >= 0 && Math.abs(b.qty - b.moved) < 1e-6);
}
for (const start of [11, 2026, 90001]) test(`random sales, deliveries, money, returns and cancellations agree with a fresh count (${start})`, () => {
  let n = start; const rnd = (k) => { n = (n * 48271) % 2147483647; return n % k; }; const pick = (list) => list[rnd(list.length)]; const s = shop(); s.receive(5000, 41);
  const customers = [s.customer, ...['X', 'Y'].map((name) => s.post('/api/customers', { name, opening_receivable: rnd(500), term_days: rnd(40) }).id)]; const orders = []; const receipts = []; const returns = []; const ships = []; let done = 0;
  const when = () => new Date(Date.now() - rnd(90) * 864e5).toISOString(); const lines = () => [s.A, s.B, s.C].filter((_, i) => i === 0 || rnd(2)).map((item_id) => ({ item_id, qty: (1 + rnd(900)) / 100, unit_price: rnd(8) ? 1 + rnd(200) : 0, discount_pct: rnd(4) ? 0 : rnd(101) }));
  const steps = [
    () => { const o = s.post('/api/orders', { customer_id: pick(customers), warehouse_id: s.wh, occurred_at: when(), lines: lines(), tax_rate: pick(config.taxRates), fee: rnd(3) ? 0 : rnd(50), discount: rnd(3) ? 0 : rnd(20), action: pick(['draft', 'confirm', 'deliver']) }); orders.push(o.id); },
    () => { const o = s.get('/api/orders/' + pick(orders)); s.post(`/api/orders/${o.id}/deliver`, rnd(2) ? {} : { lines: o.lines.map((l) => ({ item_id: l.item_id, qty: Math.floor(l.left * rnd(101)) / 100 })), occurred_at: when() }); },
    () => s.post(`/api/orders/${pick(orders)}/confirm`), () => rnd(3) || s.post(`/api/orders/${pick(orders)}/cancel`, {}), () => s.post(`/api/orders/${pick(orders)}/reopen`), () => { const o = s.get('/api/orders/' + pick(orders)); s.put('/api/orders/' + o.id, { ...o, customer_id: pick(customers), lines: lines(), discount: 0 }); },
    () => { const o = s.get('/api/orders/' + pick(orders)); receipts.push(s.post('/api/receipts', { customer_id: o.customer_id, order_id: o.id, amount: 1 + rnd(o.remaining || 1), method: pick([CASH, BANK]), occurred_at: when() }).id); },
    () => receipts.push(s.post('/api/receipts', { customer_id: pick(customers), amount: 1 + rnd(800) }).id), () => { const c = s.get('/api/customers/' + pick(customers)); receipts.push(s.post('/api/receipts', { kind: 'refund', customer_id: c.id, amount: 1 + rnd(c.credit || 1) }).id); },
    () => rnd(3) || s.post(`/api/receipts/${pick(receipts)}/cancel`), () => { const o = s.get('/api/orders/' + pick(orders)); returns.push(s.post('/api/returns', { order_id: o.id, reason: 'x', warehouse_id: pick([s.wh, s.wh2]), lines: o.lines.map((l) => ({ item_id: l.item_id, qty: Math.floor(l.returnable * rnd(101)) / 100 })), ...(rnd(2) && { refund: { method: CASH } }) }).id); },
    () => rnd(2) || s.post(`/api/returns/${pick(returns)}/cancel`), () => { const o = s.get('/api/orders/' + pick(orders)); const d = pick(o.deliveries); if (d) s.post(`/api/documents/${d.id}/cancel`); },
    () => { const o = s.get('/api/orders/' + pick(orders)); ships.push(s.post('/api/shipments', { order_id: o.id, recipient: 'x', phone: '1', address: 'y', cod: rnd(2) ? o.remaining : 0 }).id); }, () => { const h = s.get('/api/shipments/' + pick(ships)); s.post(`/api/shipments/${h.id}/status`, { status: pick(h.next) }); }, () => s.post(`/api/shipments/${pick(ships)}/cod`),
    () => s.receive(1 + rnd(50), 30 + rnd(40)),
  ];
  for (let i = 0; i < 1200; i++) { try { pick(steps)(); done += 1; } catch (e) { if (![400, 404].includes(e.status)) throw e; } if (i % 60 === 0) verify(s); }
  verify(s); assert.ok(done > 500, 'only ' + done);
});
