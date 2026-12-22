import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSales } from '../sales.js';
import { createEngine } from '../kho/engine.js';

const json = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const config = json('banhang.config.json'); const seed = json('seed/demo.json');
function app(over = {}, { demo = false, db = new DatabaseSync(':memory:') } = {}) {
  const engine = createSales({ db, config: { ...config, ...over }, seed, demoEnabled: demo });
  const call = (method, url, body = {}) => { const u = new URL(url, 'http://x'); return engine.handle(method, u.pathname, u.searchParams, body).body; };
  return { engine, call, get: (u) => call('GET', u), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b), db };
}
// A shop with 10 of item A (cost 60) and 100 of item B (cost 5).
function shop(over) {
  const a = app(over);
  const wh = a.post('/api/warehouses', { name: 'Kho' }).id;
  const A = a.post('/api/items', { name: 'A', unit: 'Cái', price: 100 }).id; const B = a.post('/api/items', { name: 'B', unit: 'Cái', price: 10 }).id;
  const sup = a.post('/api/suppliers', { name: 'NCC' }).id;
  a.post('/api/documents', { type: 'receipt', warehouse_id: wh, supplier_id: sup, complete: true, lines: [{ item_id: A, qty: 10, unit_cost: 60 }, { item_id: B, qty: 100, unit_cost: 5 }] });
  const customer = a.post('/api/customers', { name: 'Khách A' }).id;
  const order = (o = {}) => a.post('/api/orders', { customer_id: customer, warehouse_id: wh, lines: [{ item_id: A, qty: 4, unit_price: 100 }, { item_id: B, qty: 10, unit_price: 10 }], ...o });
  const stock = (id) => a.get('/api/stock').find((r) => r.id === id).qty;
  const account = () => { const c = a.get('/api/customers/' + customer); check(c); return c; };
  return { ...a, wh, A, B, sup, customer, order, stock, account };
}
// The debt breakdown must always add up to the receivable.
const check = (c) => assert.equal(c.receivable, c.aging.opening + c.aging.current + c.aging.d30 + c.aging.d60 + c.aging.over - c.deposits - c.credit, c.name);
const fails = (fn, re) => assert.throws(fn, (e) => re.test(e.message) || assert.fail(`unexpected: ${e.message}`));

test('deliver + collect in one step moves stock, cost and debt', () => {
  const s = shop();
  const o = s.order({ action: 'deliver', discount: 100, tax_rate: 10, fee: 20, pay: { amount: 160 } });
  assert.equal(o.total, 460); // (500-100)*1.1+20
  assert.equal(o.stage, 'delivered'); assert.equal(o.payment, 'partial'); assert.equal(o.outstanding, 300);
  assert.equal(s.stock(s.A), 6); assert.equal(s.stock(s.B), 90);
  assert.equal(o.revenue, 420); assert.equal(o.cost, 290);
  assert.equal(s.account().receivable, 300);
  const px = s.get('/api/documents/' + o.deliveries[0].id);
  assert.equal(px.type, 'issue'); assert.equal(px.order.number, o.number);
});

test('nothing is saved when stock is short', () => {
  const s = shop();
  fails(() => s.order({ action: 'deliver', lines: [{ item_id: s.B, qty: 1, unit_price: 1 }, { item_id: s.A, qty: 11, unit_price: 1 }] }), /Không đủ tồn/);
  assert.equal(s.get('/api/orders').count, 0); assert.equal(s.stock(s.B), 100); assert.equal(s.account().receivable, 0);
});

test('partial deliveries bill proportionally and add up to the total', () => {
  const s = shop();
  let o = s.order({ action: 'confirm', tax_rate: 8, fee: 7 });
  const total = o.total; assert.equal(s.account().receivable, 0);
  assert.equal(s.get('/api/sales/stock').find((r) => r.id === s.A).available, 6);
  o = s.post(`/api/orders/${o.id}/deliver`, { lines: [{ item_id: s.A, qty: 1 }] });
  assert.equal(o.stage, 'partial'); assert.equal(o.billed, Math.round(total / 5));
  fails(() => s.post(`/api/orders/${o.id}/deliver`, { lines: [{ item_id: s.A, qty: 4 }] }), /chỉ còn 3/);
  o = s.post(`/api/orders/${o.id}/deliver`, { lines: [{ item_id: s.B, qty: 3 }] });
  o = s.post(`/api/orders/${o.id}/deliver`, {});
  assert.equal(o.stage, 'delivered'); assert.equal(o.billed, total); assert.equal(o.deliveries.length, 3);
  assert.equal(s.account().receivable, total);
  fails(() => s.post(`/api/orders/${o.id}/deliver`, {}), /Không còn hàng/);
  assert.deepEqual(s.account().statement[0].balance, total);
});

test('cancelling the stock issue in Kho reopens the order', () => {
  const s = shop();
  const o = s.order({ action: 'deliver' });
  s.post(`/api/documents/${o.deliveries[0].id}/cancel`);
  const again = s.get('/api/orders/' + o.id);
  assert.equal(again.stage, 'confirmed'); assert.equal(s.account().receivable, 0); assert.equal(s.stock(s.A), 10);
});

test('cancelled order returns stock and turns money into credit that can be refunded', () => {
  const s = shop();
  const o = s.order({ action: 'deliver', pay: { amount: 500 } });
  fails(() => s.post('/api/receipts', { kind: 'refund', customer_id: s.customer, amount: 1 }), /chỉ còn dư 0/);
  s.post(`/api/orders/${o.id}/cancel`, { reason: 'x' });
  assert.equal(s.stock(s.A), 10); assert.equal(s.account().credit, 500); assert.equal(s.account().receivable, -500);
  fails(() => s.post('/api/receipts', { kind: 'refund', customer_id: s.customer, amount: 501 }), /chỉ còn dư 500/);
  s.post('/api/receipts', { kind: 'refund', customer_id: s.customer, amount: 200 });
  const next = s.order({ action: 'deliver' }); // remaining credit settles the next delivery
  assert.equal(next.paid, 300); assert.equal(next.outstanding, 200); assert.equal(s.account().receivable, 200);
});

test('general receipts settle opening balance, then oldest orders', () => {
  const s = shop();
  s.put('/api/customers/' + s.customer, { name: 'Khách A', opening_receivable: 100, term_days: 5 });
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const old = s.order({ action: 'deliver', occurred_at: day(20), lines: [{ item_id: s.A, qty: 1, unit_price: 100 }] });
  const recent = s.order({ action: 'deliver', occurred_at: day(1), lines: [{ item_id: s.A, qty: 1, unit_price: 100 }] });
  assert.equal(s.get('/api/orders/' + old.id).late_days, 15);
  s.post('/api/receipts', { customer_id: s.customer, amount: 250 });
  assert.equal(s.get('/api/orders/' + old.id).payment, 'paid'); assert.equal(s.get('/api/orders/' + recent.id).paid, 50);
  const c = s.account(); assert.equal(c.receivable, 50); assert.equal(c.overdue, 0); assert.equal(c.aging.current, 50);
});

test('deposits stay on their order and over-collecting is refused', () => {
  const s = shop();
  const o = s.order({ action: 'confirm', pay: { amount: 200 } });
  assert.equal(s.account().deposits, 200); assert.equal(s.account().credit, 0);
  fails(() => s.post('/api/receipts', { customer_id: s.customer, order_id: o.id, amount: 301 }), /chỉ còn phải thu/);
  s.post('/api/receipts', { customer_id: s.customer, order_id: o.id, amount: 300 });
  assert.equal(s.get('/api/orders/' + o.id).payment, 'paid');
});

test('quote converts once, order can be edited and reopened', () => {
  const s = shop();
  const q = s.post('/api/quotes', { action: 'send', customer_id: s.customer, warehouse_id: s.wh, lines: [{ item_id: s.A, qty: 2, unit_price: 90, discount_pct: 10 }] });
  assert.equal(q.total, 162); assert.equal(q.stage, 'sent');
  const o = s.post(`/api/quotes/${q.id}/convert`);
  assert.equal(o.total, 162); assert.equal(o.quote.number, q.number); assert.equal(s.get('/api/quotes/' + q.id).stage, 'accepted');
  fails(() => s.post(`/api/quotes/${q.id}/convert`), /đã chuyển/);
  s.call('DELETE', '/api/orders/' + o.id);
  assert.equal(s.get('/api/quotes/' + q.id).stage, 'sent');
  const o2 = s.post(`/api/quotes/${q.id}/convert`);
  s.post(`/api/orders/${o2.id}/confirm`); fails(() => s.put('/api/orders/' + o2.id, o2), /đơn nháp/);
  assert.equal(s.post(`/api/orders/${o2.id}/reopen`).stage, 'draft');
});

test('credit limit can block a delivery', () => {
  const s = shop({ creditLimit: 'block' });
  s.put('/api/customers/' + s.customer, { name: 'Khách A', credit_limit: 400 });
  fails(() => s.order({ action: 'deliver' }), /Vượt hạn mức/);
  assert.equal(s.stock(s.A), 10);
  s.order({ action: 'deliver', pay: { amount: 0 }, lines: [{ item_id: s.A, qty: 4, unit_price: 100 }] });
});

test('rejects bad input', () => {
  const s = shop(); const line = { item_id: s.A, qty: 1, unit_price: 1 };
  for (const [over, re] of [[{ lines: [] }, /ít nhất/], [{ lines: [line, line] }, /bị lặp/], [{ lines: [{ ...line, qty: -1 }] }, /số lượng/], [{ lines: [{ ...line, discount_pct: 101 }] }, /chiết khấu/],
    [{ lines: [line], discount: 2 }, /lớn hơn/], [{ tax_rate: 7 }, /Thuế/], [{ customer_id: 'x' }, /Chọn/], [{ pay: { amount: 5 } }, /Xác nhận đơn/]]) fails(() => s.order(over), re);
  assert.equal(s.get('/api/orders').count, 0);
});

test('demo data loads, balances, and resets', () => {
  const s = app({}, { demo: true });
  const snap = () => { const c = s.get('/api/customers'); c.forEach(check); const { recent, ...o } = s.get('/api/sales/overview'); return { c: c.map((x) => [x.code, x.receivable, x.overdue]), rev: o.flows, stock: s.get('/api/stock').map((r) => [r.code, r.qty]) }; };
  const first = snap(); assert.ok(first.c.some(([, , late]) => late > 0));
  assert.ok(s.get('/api/orders').count >= 12);
  s.post('/api/demo/reset'); assert.deepEqual(snap(), first);
  assert.equal(s.engine.handle('GET', '/api/debts.csv', new URLSearchParams()).status, 200);
  assert.match(s.engine.handle('GET', '/api/orders.csv', new URLSearchParams()).body, /DH000001/);
});

test('opens an existing Flint Kho database and keeps its data', () => {
  const db = new DatabaseSync(':memory:');
  createEngine({ db, config, seed, demoEnabled: true });
  const s = app({}, { demo: true, db });
  assert.equal(s.get('/api/stock').length, 14); assert.equal(s.get('/api/customers').length, 0);
});

test('supplier payment works', () => {
  const s = shop(); s.post(`/api/suppliers/${s.sup}/payments`, { amount: 100 });
  assert.equal(s.get('/api/suppliers')[0].payable, 1000);
});

test('partial returns restock, lower the debt, refund the rest and add up', () => {
  const s = shop();
  // 500 goods, 100 off, 10% VAT, 20 delivery: 460, of which 440 can come back
  const o = s.order({ action: 'deliver', discount: 100, tax_rate: 10, fee: 20, pay: { amount: 400 } });
  const back = (lines, more) => s.post('/api/returns', { order_id: o.id, reason: 'Lỗi', lines, ...more });
  const a = back([{ item_id: s.A, qty: 1 }], { refund: { method: 'Tiền mặt' } }); // 88: 60 off the debt, 28 back in cash
  assert.equal(a.total, 88); assert.equal(a.debt_offset, 60); assert.equal(a.refunded, 28); assert.equal(a.pending, 0);
  assert.equal(s.stock(s.A), 7); assert.equal(s.account().receivable, 0);
  fails(() => back([{ item_id: s.A, qty: 4 }]), /chỉ còn 3/); fails(() => back([]), /Chọn hàng/); fails(() => back([{ item_id: s.A, qty: 1 }], { reason: '' }), /lý do/);
  fails(() => back([{ item_id: s.A, qty: 1 }], { deduction: 10 }), /lý do khấu trừ/); fails(() => back([{ item_id: s.A, qty: 1 }], { deduction: 89, deduction_note: 'x' }), /lớn hơn/);
  const b = back([{ item_id: s.B, qty: 10 }], { deduction: 8, deduction_note: 'Móp hộp' }); // 88 - 8, refunded later
  assert.equal(b.total, 80); assert.equal(b.pending, 80); assert.equal(s.account().credit, 80);
  s.post('/api/receipts', { kind: 'refund', customer_id: s.customer, return_id: b.id, amount: 30 });
  assert.equal(s.get('/api/returns/' + b.id).pending, 50); fails(() => s.post('/api/receipts', { kind: 'refund', customer_id: s.customer, return_id: b.id, amount: 51 }), /chỉ còn phải hoàn 50/);
  const c = back([{ item_id: s.A, qty: 3 }]); assert.equal(a.goods + b.goods + c.goods, 440);
  const now = s.get('/api/orders/' + o.id); assert.equal(now.returned, 'all'); assert.equal(now.remaining, 0); assert.equal(now.revenue, 420 - 400 + 8); assert.equal(now.cost, 0);
  assert.equal(s.stock(s.A), 10); assert.equal(s.stock(s.B), 100);
  assert.equal(s.account().statement[0].balance, s.account().receivable); assert.equal(s.account().receivable, -(50 + 264));
  assert.equal(s.get('/api/items/' + s.A).ledger[0].number, c.number);
  fails(() => s.post(`/api/orders/${o.id}/cancel`), /phiếu trả hàng/); fails(() => s.post(`/api/documents/${o.deliveries[0].id}/cancel`), /phiếu trả hàng/);
});

test('cancelling a return takes the goods and the refund back', () => {
  const s = shop();
  const o = s.order({ action: 'deliver', pay: { amount: 500 } });
  const r = s.post('/api/returns', { order_id: o.id, reason: 'x', lines: [{ item_id: s.A, qty: 2 }], refund: { method: 'Tiền mặt' } });
  assert.equal(r.refunded, 200); assert.equal(s.account().receivable, 0);
  s.post(`/api/returns/${r.id}/cancel`);
  assert.equal(s.stock(s.A), 6); assert.equal(s.account().receivable, 0); assert.equal(s.get('/api/orders/' + o.id).payment, 'paid'); assert.equal(s.get('/api/receipts').refunded, 0);
  fails(() => s.post(`/api/returns/${r.id}/cancel`), /đã hủy/);
});

test('a return on an unpaid deposit order never refunds more than was paid', () => {
  const s = shop();
  const o = s.order({ action: 'confirm', pay: { amount: 100 } });
  s.post(`/api/orders/${o.id}/deliver`, { lines: [{ item_id: s.A, qty: 2 }] });
  const r = s.post('/api/returns', { order_id: o.id, reason: 'x', lines: [{ item_id: s.A, qty: 2 }], refund: { method: 'Tiền mặt' } });
  assert.equal(r.debt_offset, 200); assert.equal(r.refunded, 0); assert.equal(s.account().deposits, 100);
});

test('shipment with cash on delivery, and goods that come back', () => {
  const s = shop(); const to = { recipient: 'A', phone: '1', address: 'x' };
  const o = s.order({ action: 'deliver', ship: { ...to, cod: 500 } });
  let h = o.shipments[0]; assert.equal(h.cod_pending, 500);
  fails(() => s.post(`/api/shipments/${h.id}/cod`), /không có tiền/); fails(() => s.post(`/api/shipments/${h.id}/status`, { status: 'returned' }), /Không chuyển/);
  s.post(`/api/shipments/${h.id}/status`, { status: 'shipping' }); s.post(`/api/shipments/${h.id}/status`, { status: 'delivered' });
  h = s.post(`/api/shipments/${h.id}/cod`, { method: 'Chuyển khoản' }); assert.equal(h.cod_pending, 0); assert.equal(s.get('/api/orders/' + o.id).payment, 'paid');
  fails(() => s.post('/api/shipments', { order_id: o.id, ...to }), /Không còn đợt/);
  fails(() => s.order({ action: 'deliver', ship: { ...to, cod: 501 } }), /lớn hơn/); assert.equal(s.stock(s.A), 6);
  const p = s.order({ action: 'deliver', ship: to }); const id = p.shipments[0].id;
  for (const status of ['shipping', 'failed', 'returned']) s.post(`/api/shipments/${id}/status`, { status });
  assert.equal(s.get('/api/orders/' + p.id).returned, 'all'); assert.equal(s.stock(s.A), 6); assert.equal(s.account().receivable, 0);
});

test('price books, line notes, picking and taking over a confirmed order', () => {
  const s = shop();
  const id = s.post('/api/price-books', { name: 'Sỉ', percent: -10, customers: [s.customer], prices: { [s.A]: 77 } }).id;
  let [book] = s.get('/api/price-books'); assert.equal(book.prices[s.A], 77); assert.equal(book.running, true); assert.deepEqual(book.customers, [s.customer]);
  s.put('/api/price-books/' + id, { ...book, ends: '2020-01-01' }); assert.equal(s.get('/api/price-books')[0].running, false);
  const o = s.order({ action: 'confirm', pay: { amount: 100 }, lines: [{ item_id: s.A, qty: 2, unit_price: 77, note: 'gói quà' }] });
  assert.equal(o.lines[0].note, 'gói quà'); assert.equal(s.post(`/api/orders/${o.id}/pick`, { state: 'picked' }).picking, 'picked');
  const sold = s.put('/api/orders/' + o.id, { ...o, action: 'deliver', pay: { amount: 54 } });
  assert.equal(sold.stage, 'delivered'); assert.equal(sold.payment, 'paid'); assert.equal(sold.number, o.number);
  fails(() => s.put('/api/orders/' + o.id, { ...o, action: 'deliver' }), /đã xuất kho/);
});

test('product pictures', () => {
  const s = shop(); const data = 'data:image/png;base64,iVBORw0KGgo=';
  s.put(`/api/items/${s.A}/image`, { data }); assert.equal(s.get('/api/sales/stock').find((r) => r.id === s.A).image, data);
  fails(() => s.put(`/api/items/${s.A}/image`, { data: 'data:image/svg+xml;base64,AAAA' }), /PNG/);
  s.put(`/api/items/${s.A}/image`, { data: '' }); assert.equal(s.get('/api/items/' + s.A).image, '');
});

test('cash on delivery is not settled from money the customer has in credit', () => {
  const s = shop();
  s.post('/api/receipts', { customer_id: s.customer, amount: 1000 });
  const o = s.order({ action: 'deliver', ship: { recipient: 'A', phone: '1', address: 'x', cod: 500 } });
  assert.equal(o.remaining, 500); assert.equal(s.account().credit, 1000);
  s.post(`/api/shipments/${o.shipments[0].id}/status`, { status: 'delivered' }); s.post(`/api/shipments/${o.shipments[0].id}/cod`, {});
  assert.equal(s.get('/api/orders/' + o.id).remaining, 0); assert.equal(s.account().credit, 1000);
});
