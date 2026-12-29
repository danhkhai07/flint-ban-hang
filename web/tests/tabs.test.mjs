// node --test web/tests/*.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { change, keyOf, pageKey, pass, settle, shelf, shut, visit } from '../src/kit/tabs.ts';
import { numberOf, passes, pasted, spread } from '../src/kit/cells.ts';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const keys = (s) => s.tabs.map((t) => t.key);

test('an order being written stays while other tabs are looked at', () => {
  const store = memory(); const kept = shelf(store, 'chu');
  let s = kept.open('/');
  s = visit(s, '/don-hang'); s = visit(s, '/don-hang/moi');
  const draft = { customer_id: 'k1', lines: [{ item_id: 'a', qty: 3 }] };
  kept.keep('/don-hang/moi', draft); s = change(s, '/don-hang/moi', { unsaved: true, title: 'Tạo đơn hàng' });
  s = visit(s, '/khach-hang'); s = visit(s, '/don-hang?open=7');
  assert.deepEqual(keys(s), ['/', '/don-hang', '/don-hang/moi', '/khach-hang', '/don-hang#7']);
  s = visit(s, '/don-hang/moi');
  assert.equal(s.active, '/don-hang/moi'); assert.equal(s.tabs[2].unsaved, true);
  assert.deepEqual(kept.draft('/don-hang/moi'), draft);
  kept.save(s); // the page is opened again
  const again = shelf(store, 'chu'); const back = again.open('/');
  assert.deepEqual(back, s); assert.deepEqual(again.draft('/don-hang/moi'), draft);
  assert.equal(shelf(store, 'thu-ngan').draft('/don-hang/moi'), null, 'nobody else gets it');
  assert.deepEqual(keys(shelf(store, 'thu-ngan').open('/')), ['/']);
});

test('saving closes the form and opens the paper', () => {
  let s = visit(visit({ tabs: [{ key: '/', loc: '/', title: '' }], active: '/' }, '/don-hang'), '/don-hang/moi');
  s = visit(s, '/don-hang?open=9', '/don-hang/moi');
  assert.deepEqual(keys(s), ['/', '/don-hang', '/don-hang#9']); assert.equal(s.active, '/don-hang#9');
  const other = visit(visit(s, '/bao-gia/moi'), '/khach-hang'); // the answer comes when another tab is in front
  assert.deepEqual(keys(visit(other, '/bao-gia?open=1', '/bao-gia/moi')).filter((k) => k !== '/bao-gia#1'), ['/', '/don-hang', '/don-hang#9', '/khach-hang']);
});

test('closing goes to the neighbour, the first tab stays', () => {
  let s = visit(visit({ tabs: [{ key: '/', loc: '/', title: '' }], active: '/' }, '/don-hang'), '/khach-hang');
  s = shut(s, '/khach-hang'); assert.equal(s.active, '/don-hang');
  s = shut(s, '/'); assert.equal(s.tabs.length, 2);
  s = shut(s, '/don-hang'); assert.deepEqual([keys(s), s.active], [['/'], '/']);
});

test('a filter is no tab of its own, and a broken memory opens the first page', () => {
  assert.equal(keyOf('/don-hang?stage=open'), '/don-hang'); assert.equal(keyOf('/don-hang/moi?customer=3'), '/don-hang/moi');
  const s = visit(visit({ tabs: [{ key: '/', loc: '/', title: '' }], active: '/' }, '/don-hang'), '/don-hang?stage=open');
  assert.equal(s.tabs[1].loc, '/don-hang?stage=open');
  for (const bad of ['{', '[]', '{"tabs":7}', '{"tabs":[{"key":"x","loc":"/y"},null]}']) { const m = memory(); m.setItem('flint-tabs:a', bad); assert.deepEqual(keys(shelf(m, 'a').open('/')), ['/']); }
});

test('numbers as people type them', () => {
  for (const [text, n] of [['1.250.000', 1250000], ['1,250,000', 1250000], ['2,5', 2.5], ['12.5', 12.5], ['12.500', 12500], ['0.125', 0.125], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['8%', 8], ['95.000 ₫', 95000], ['', null], ['ba', null], ['1-2', null]]) assert.equal(numberOf(text), n, text);
});

test('the boxes above the columns', () => {
  assert.ok(passes('Sơn nội thất', 'son noi')); assert.ok(!passes('Sơn', 'keo')); assert.ok(passes(250000, '>200.000')); assert.ok(!passes(5, '<5')); assert.ok(passes(720000, '720', '720.000')); assert.ok(passes(3, '=3'));
});

test('a paste from Excel only lands on cells that may change', () => {
  assert.deepEqual(pasted('A\t2\r\n"B ""x""\ny"\t3\r\n'), [['A', '2'], ['B "x"\ny', '3']]);
  const rows = [{ id: 1, draft: true }, { id: 2, draft: false }, { id: 3, draft: true }];
  const out = spread([['5', '100'], ['6', '200'], ['7', '300'], ['8', '400']], rows, ['name', 'qty', 'price'], { row: 0, col: 1 }, (r, k) => r.draft && k !== 'name');
  assert.deepEqual(out.cells.map((c) => [c.row.id, c.key, c.text]), [[1, 'qty', '5'], [1, 'price', '100'], [3, 'qty', '7'], [3, 'price', '300']]); assert.equal(out.refused, 4);
});

test('a layout without tabs shows one page, the tabs wait', () => {
  const store = memory(); const kept = shelf(store, 'chu');
  let s = visit(visit(visit({ tabs: [{ key: '/', loc: '/', title: '' }], active: '/' }, '/don-hang'), '/don-hang/moi'), '/khach-hang');
  s = pass(s, '/hang-hoa?nhom=2'); assert.equal(s.active, pageKey('/hang-hoa?nhom=2')); assert.equal(s.tabs.at(-1).passing, true);
  kept.save(s); assert.deepEqual(keys(kept.open('/')), ['/', '/don-hang', '/don-hang/moi', '/khach-hang'], 'a page only looked at is not kept');
  s = pass(s, '/kho'); assert.deepEqual(keys(s), ['/', '/don-hang', '/don-hang/moi', '/khach-hang', '/kho'], 'one page at a time');
  const back = settle(s, '/kho'); assert.equal(back.active, '/kho'); assert.ok(back.tabs.every((t) => !t.passing));
});

test('a form left in a layout without tabs is gone, one in the back stays', () => {
  const start = visit({ tabs: [{ key: '/', loc: '/', title: '' }], active: '/' }, '/don-hang/moi');
  assert.deepEqual(keys(pass(start, '/don-hang')), ['/', '/don-hang']);
  assert.deepEqual(keys(pass(visit(start, '/khach-hang'), '/don-hang')), ['/', '/don-hang/moi', '/khach-hang', '/don-hang']);
  assert.deepEqual(keys(pass(visit(start, '/khach-hang'), '/don-hang', '/don-hang/moi')), ['/', '/khach-hang', '/don-hang'], 'saved meanwhile');
  assert.equal(pass(start, '/don-hang/moi'), start);
  assert.equal(pageKey('/don-hang?open=7'), '/don-hang', 'a paper over its list is the same page');
});
