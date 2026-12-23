import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document ??= { baseURI: 'http://local/' };
const { blank, revive } = await import('../src/pos/bill.js');

test('bills saved by an older release open with every field the till needs', () => {
  const { req, split, open, ...old } = blank([]); old.lines = [{ item_id: 'a', qty: 2, unit_price: 5 }, null, { qty: 1 }];
  const [b] = revive({ bills: [old, null, { type: 'gone' }, { type: 'return', order: null }] }).bills;
  assert.equal(typeof b.req, 'string'); assert.ok(b.req.length > 5); assert.deepEqual(b.open, []); assert.equal(b.split, null); assert.equal(b.key, old.key); assert.equal(b.lines.length, 1);
});

test('damaged till storage gives an empty till', () => {
  for (const bad of [null, 5, [], {}, { bills: 'x' }, { bills: [1], settings: 3 }]) { const out = revive(bad); assert.deepEqual(out.bills, []); assert.deepEqual(out.settings, {}); }
});
