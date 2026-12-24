// Around the sale: shipments with cash on delivery, price books and product pictures. Used by sales.js only.
export const SHIP_STATUS = ['pending', 'handed', 'shipping', 'delivered', 'failed', 'returned', 'cancelled'];
const NEXT = { pending: ['handed', 'shipping', 'delivered', 'cancelled'], handed: ['shipping', 'delivered', 'failed'], shipping: ['delivered', 'failed'], failed: ['shipping', 'returned'], delivered: [], returned: [], cancelled: [] };
const ok = (status, body) => ({ status, body });

export function createExtras({ db, config, kho, books, imageUrls, helpers }) {
  const { one, all, run, tx } = kho;
  const { str, int, pick, parseTime, parseDay, now, today, normalize, sum, bad, missing, nextNumber, findDoc, writeReturn, writeReceipt } = helpers;
  db.exec(`
  CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL REFERENCES sales_docs(id),
    document_id TEXT REFERENCES documents(id) ON DELETE SET NULL, status TEXT NOT NULL,
    recipient TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, carrier TEXT NOT NULL DEFAULT '', tracking TEXT NOT NULL DEFAULT '',
    packages INTEGER NOT NULL DEFAULT 1, cost INTEGER NOT NULL DEFAULT 0, cod INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
    receipt_id TEXT REFERENCES receipts(id) ON DELETE SET NULL, return_id TEXT REFERENCES sales_returns(id) ON DELETE SET NULL,
    history TEXT NOT NULL DEFAULT '[]', occurred_at TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS shipments_order ON shipments(order_id);
  CREATE TABLE IF NOT EXISTS price_books (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, percent REAL NOT NULL DEFAULT 0, groups TEXT NOT NULL DEFAULT '[]', customers TEXT NOT NULL DEFAULT '[]',
    starts TEXT NOT NULL DEFAULT '', ends TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS price_book_items (
    book_id TEXT NOT NULL REFERENCES price_books(id) ON DELETE CASCADE, item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    price INTEGER NOT NULL, PRIMARY KEY (book_id, item_id));
  CREATE TABLE IF NOT EXISTS item_images (item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, data TEXT NOT NULL, updated_at TEXT NOT NULL);
  UPDATE item_images SET data = replace(data, '.svg', '.webp') WHERE data LIKE '/hinh/HH%.svg'; -- demo pictures were drawings before
`);

  // ---------- shipments ----------
  const select = `SELECT h.*, s.number AS order_number, s.customer_id, c.name AS customer_name, d.number AS document_number, r.number AS receipt_number, r.amount AS cod_received, t.number AS return_number
    FROM shipments h JOIN sales_docs s ON s.id=h.order_id JOIN customers c ON c.id=s.customer_id LEFT JOIN documents d ON d.id=h.document_id
    LEFT JOIN receipts r ON r.id=h.receipt_id AND r.cancelled=0 LEFT JOIN sales_returns t ON t.id=h.return_id`;
  const row = (h) => ({ ...h, history: JSON.parse(h.history), next: NEXT[h.status], cod_pending: h.cod > 0 && !h.receipt_number && !['returned', 'cancelled'].includes(h.status) ? h.cod : 0 });
  function getShipment(id) { const h = one(`${select} WHERE h.id=?`, id); if (!h) throw missing(); return row(h); }
  function listShipments(params) {
    const where = ['1=1']; const args = [];
    for (const [key, column] of [['order', 'h.order_id'], ['carrier', 'h.carrier'], ['customer', 's.customer_id']]) if (params.get(key)) { where.push(`${column}=?`); args.push(params.get(key)); }
    if (params.get('from')) { where.push('h.occurred_at>=?'); args.push(params.get('from')); }
    if (params.get('to')) { where.push('h.occurred_at<?'); args.push(params.get('to')); }
    let rows = all(`${select} WHERE ${where.join(' AND ')} ORDER BY h.occurred_at DESC, h.number DESC`, ...args).map(row);
    const q = normalize(params.get('q')?.trim());
    if (q) rows = rows.filter((h) => normalize(`${h.number} ${h.order_number} ${h.tracking} ${h.recipient} ${h.customer_name} ${h.phone} ${h.phone.replace(/\s/g, '')}`).includes(q));
    if (params.get('cod')) rows = rows.filter((h) => params.get('cod') === 'pending' ? h.status === 'delivered' && h.cod_pending : h.receipt_number);
    const states = rows.reduce((m, h) => { m[h.status] = (m[h.status] ?? 0) + 1; return m; }, { all: rows.length });
    const state = params.get('state');
    if (state) rows = rows.filter((h) => state === 'open' ? ['pending', 'handed', 'shipping'].includes(h.status) : h.status === state);
    return { states, count: rows.length, cod_pending: sum(rows, (h) => h.cod_pending), cost: sum(rows.filter((h) => h.status !== 'cancelled'), (h) => h.cost), rows: rows.slice(0, 500) };
  }
  const fields = (data) => [str(data, 'recipient', { required: true, max: 120, label: 'tên người nhận' }), str(data, 'phone', { required: true, max: 60, label: 'số điện thoại người nhận' }),
    str(data, 'address', { required: true, max: 300, label: 'địa chỉ giao' }), pick(data.carrier, config.carriers), str(data, 'tracking', { max: 60, label: 'Mã vận đơn' }),
    Math.max(1, int(data.packages ?? 1, 'Số kiện', 999)), int(data.cost, 'Phí trả đơn vị giao'), int(data.cod, 'Tiền thu hộ'), str(data, 'note', { max: 300, label: 'Ghi chú giao hàng' })];
  function checkCod(orderId, cod, own = null) {
    const order = findDoc('order', orderId); const o = books(order.customer_id).orders.get(orderId);
    const others = sum(all('SELECT * FROM shipments WHERE order_id=? AND id<>?', orderId, own ?? '').map((h) => getShipment(h.id)), (h) => h.cod_pending);
    const left = Math.max(0, o.net - o.direct - others);
    if (cod > left) throw bad(`Tiền thu hộ lớn hơn số đơn còn phải thu (${left.toLocaleString('vi-VN')}).`);
  }
  function writeShipment(data) {
    if (findDoc('order', data.order_id).status !== 'confirmed') throw bad('Chỉ tạo vận đơn cho đơn đã xác nhận.');
    const issue = one(`SELECT d.id FROM order_issues oi JOIN documents d ON d.id=oi.document_id WHERE oi.order_id=? AND d.status='completed'
      AND NOT EXISTS (SELECT 1 FROM shipments h WHERE h.document_id=d.id AND h.status<>'cancelled') ORDER BY d.occurred_at DESC, d.number DESC LIMIT 1`, data.order_id);
    if (!issue) throw bad('Không còn đợt xuất kho nào chưa có vận đơn.');
    const values = fields(data); checkCod(data.order_id, values[7]);
    const id = crypto.randomUUID(); const at = parseTime(data.occurred_at);
    run('INSERT INTO shipments(recipient,phone,address,carrier,tracking,packages,cost,cod,note,id,number,order_id,document_id,status,history,occurred_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...values, id,
      nextNumber('shipments', 'number', 'shipment'), data.order_id, issue.id, 'pending', JSON.stringify([{ at, status: 'pending' }]), at, now());
    return id;
  }
  function updateShipment(id, data) {
    const h = getShipment(id);
    if (['returned', 'cancelled'].includes(h.status)) throw bad('Vận đơn đã kết thúc.');
    const values = fields(data);
    if (h.receipt_number && values[7] !== h.cod) throw bad('Đã nhận tiền thu hộ, không đổi được số tiền.');
    if (!h.receipt_number) checkCod(h.order_id, values[7], id);
    run('UPDATE shipments SET recipient=?,phone=?,address=?,carrier=?,tracking=?,packages=?,cost=?,cod=?,note=? WHERE id=?', ...values, id);
  }
  function moveShipment(id, data) {
    const h = getShipment(id);
    if (!NEXT[h.status].includes(data.status)) throw bad('Không chuyển được sang trạng thái này.');
    const at = parseTime(data.occurred_at); const note = str(data, 'note', { max: 300, label: 'Ghi chú' }); let returnId = null;
    if (data.status === 'returned' && h.document_id) { // undelivered goods go back on the shelf
      const o = books(h.customer_id).orders.get(h.order_id);
      const lines = all('SELECT item_id, qty FROM document_lines WHERE document_id=?', h.document_id).map((l) => ({ item_id: l.item_id, qty: Math.min(l.qty, o.delivered.get(l.item_id) - o.returned.get(l.item_id)) })).filter((l) => l.qty > 0);
      if (lines.length) returnId = writeReturn({ order_id: h.order_id, warehouse_id: one('SELECT warehouse_id FROM documents WHERE id=?', h.document_id).warehouse_id, reason: config.failedDeliveryReason ?? 'Giao không thành công', note: `Vận đơn ${h.number}${note ? ': ' + note : ''}`, lines, occurred_at: data.occurred_at }, true);
    }
    run('UPDATE shipments SET status=?, history=?, return_id=? WHERE id=?', data.status, JSON.stringify([...h.history, { at, status: data.status, ...(note && { note }) }]), returnId, id);
  }
  function collectCod(id, data) {
    const h = getShipment(id);
    if (h.status !== 'delivered' || !h.cod_pending) throw bad('Vận đơn không có tiền thu hộ đang chờ.');
    const receipt = writeReceipt({ kind: 'collect', customer_id: h.customer_id, order_id: h.order_id, amount: h.cod, method: data.method, note: `Thu hộ vận đơn ${h.number}`, occurred_at: data.occurred_at });
    run('UPDATE shipments SET receipt_id=? WHERE id=?', receipt, id);
  }

  // ---------- price books ----------
  // A book sets prices by a percentage over the list price, with fixed prices for chosen items.
  // It applies by itself to its customers first, then to its customer groups; the till can also pick one by hand.
  const parseBook = (b) => { const day = today(); return { ...b, groups: JSON.parse(b.groups), customers: JSON.parse(b.customers), active: Boolean(b.active), running: Boolean(b.active) && (!b.starts || b.starts <= day) && (!b.ends || b.ends >= day),
    prices: Object.fromEntries(all('SELECT item_id, price FROM price_book_items WHERE book_id=?', b.id).map((p) => [p.item_id, p.price])) }; };
  const listBooks = () => all('SELECT * FROM price_books ORDER BY created_at, name').map(parseBook);
  function saveBook(data, id) {
    if (id && !one('SELECT 1 FROM price_books WHERE id=?', id)) throw missing();
    const percent = Number(data.percent ?? 0);
    if (!Number.isFinite(percent) || percent < -100 || percent > 1000) throw bad('Tỷ lệ tăng giảm không hợp lệ.');
    const list = (v, table) => JSON.stringify((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && (table ? one(`SELECT 1 FROM ${table} WHERE id=?`, x) : (config.customerGroups ?? []).some((g) => g.id === x))));
    const starts = parseDay(data.starts); const ends = parseDay(data.ends);
    if (starts && ends && ends < starts) throw bad('Ngày kết thúc phải sau ngày bắt đầu.');
    const values = [str(data, 'name', { required: true, max: 120, label: 'tên bảng giá' }), percent, list(data.groups), list(data.customers, 'customers'), starts, ends, data.active === false ? 0 : 1];
    const bookId = id ?? crypto.randomUUID();
    if (id) run('UPDATE price_books SET name=?,percent=?,groups=?,customers=?,starts=?,ends=?,active=? WHERE id=?', ...values, id);
    else run('INSERT INTO price_books(name,percent,groups,customers,starts,ends,active,id,created_at) VALUES (?,?,?,?,?,?,?,?,?)', ...values, bookId, now());
    if (data.prices && typeof data.prices === 'object') {
      run('DELETE FROM price_book_items WHERE book_id=?', bookId);
      for (const [item, price] of Object.entries(data.prices)) if (price !== null && price !== '' && one('SELECT 1 FROM items WHERE id=?', item)) run('INSERT INTO price_book_items VALUES (?,?,?)', bookId, item, int(price, 'Giá bán'));
    }
    return bookId;
  }

  // ---------- product pictures ----------
  const images = () => Object.fromEntries(all(imageUrls ? 'SELECT item_id, updated_at, CASE WHEN substr(data,1,1)=\'/\' THEN data END AS data FROM item_images' : 'SELECT item_id, data FROM item_images')
    .map((r) => [r.item_id, r.data ?? `/api/items/${r.item_id}/image?v=${Date.parse(r.updated_at)}`]));
  function saveImage(itemId, data) {
    if (!one('SELECT 1 FROM items WHERE id=?', itemId)) throw missing();
    if (!data) { run('DELETE FROM item_images WHERE item_id=?', itemId); return; }
    if (typeof data !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw bad('Ảnh phải là PNG, JPG hoặc WebP.');
    if (data.length > 300_000) throw bad('Ảnh quá lớn.');
    putImage(itemId, data);
  }
  const putImage = (itemId, data) => run('INSERT INTO item_images VALUES (?,?,?) ON CONFLICT(item_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', itemId, data, now());

  // ---------- demo ----------
  const clear = () => { for (const t of ['shipments', 'price_book_items', 'price_books', 'item_images']) run(`DELETE FROM ${t}`); };
  function seed(data, id) {
    for (const i of data.items) if (/^\/hinh\/[\w-]+\.webp$/.test(i.image ?? '')) putImage(id('items', i.code), i.image);
    for (const b of data.priceBooks ?? []) saveBook({ ...b, customers: (b.customers ?? []).map((c) => id('customers', c)), prices: Object.fromEntries(Object.entries(b.prices ?? {}).map(([code, p]) => [id('items', code), p])) });
  }

  function handle(method, path, params, body) {
    let m;
    if (path === '/api/shipments') {
      if (method === 'GET') return ok(200, listShipments(params));
      if (method === 'POST') return ok(201, getShipment(tx(() => writeShipment(body))));
    }
    if ((m = /^\/api\/shipments\/([\w-]+)(?:\/(status|cod))?$/.exec(path))) {
      if (!m[2] && method === 'PUT') tx(() => updateShipment(m[1], body));
      else if (m[2] === 'status' && method === 'POST') tx(() => moveShipment(m[1], body));
      else if (m[2] === 'cod' && method === 'POST') tx(() => collectCod(m[1], body));
      else if (m[2] || method !== 'GET') throw missing();
      return ok(200, getShipment(m[1]));
    }
    if (path === '/api/price-books') {
      if (method === 'GET') return ok(200, listBooks());
      if (method === 'POST') return ok(201, { id: tx(() => saveBook(body)) });
    }
    if ((m = /^\/api\/price-books\/([\w-]+)$/.exec(path))) {
      if (method === 'PUT') return ok(200, { id: tx(() => saveBook(body, m[1])) });
      if (method === 'DELETE') { tx(() => run('DELETE FROM price_books WHERE id=?', m[1])); return ok(200, { ok: true }); }
    }
    if ((m = /^\/api\/items\/([\w-]+)\/image$/.exec(path)) && method === 'PUT') { tx(() => saveImage(m[1], body.data)); return ok(200, { ok: true }); }
    return null;
  }
  return { handle, images, listBooks, listShipments, writeShipment, moveShipment, clear, seed };
}
