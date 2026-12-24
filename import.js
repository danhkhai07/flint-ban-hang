// Loads lists of goods and customers that people already have in Excel. A dry run does all the work and takes it back.
import { HttpError } from './kho/engine.js';

const bad = (message) => new HttpError(400, message);
const MAX = 5000;
// "1.250.000", "1,250,000", "12,5", "12.500 đ" and plain numbers. "0,125" and "1.250,500" are fractions
export function readNumber(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[\s₫đ]/gi, ''); if (!s) return undefined;
  if (/^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  const n = Number(s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', ''));
  return Number.isFinite(n) ? n : NaN;
}
const text = (v) => String(v ?? '').trim();

export function createImport({ sales, config }) {
  const { one, tx, kho, saveCustomer } = sales; const undo = Symbol('undo');
  const numbers = (row, keys) => { const out = {}; for (const [k, label] of keys) { const n = readNumber(row[k]); if (n === undefined) continue; if (Number.isNaN(n) || n < 0) throw bad(`${label} "${text(row[k])}" không phải là số.`); out[k] = n; } return out; };

  function item(row, seen) {
    const code = text(row.code); const barcode = text(row.barcode); const name = text(row.name);
    const old = (code && one('SELECT id FROM items WHERE code=?', code)) || (!code && barcode && one('SELECT id FROM items WHERE barcode=?', barcode)) || (!code && !barcode && one('SELECT id FROM items WHERE name=? COLLATE NOCASE', name)) || null;
    if (old && seen.has(old.id)) throw bad('Trùng với một dòng ở trên.');
    const values = numbers(row, [['price', 'Giá bán'], ['cost', 'Giá vốn'], ['min_stock', 'Định mức tồn'], ['qty', 'Tồn đầu']]);
    const { qty, ...rest } = values; const base = old ? kho.handle('GET', '/api/items/' + old.id, new URLSearchParams(), null).body : { active: true };
    const given = Object.fromEntries(['code', 'name', 'unit', 'category', 'barcode', 'note'].filter((k) => text(row[k])).map((k) => [k, text(row[k])]));
    const fields = { ...base.fields }; for (const f of config.itemFields ?? []) if (text(row[f.id])) fields[f.id] = text(row[f.id]);
    const id = kho.saveItem({ ...base, category: base.category ?? '', unit: base.unit ?? config.units?.[0] ?? 'Cái', ...given, ...rest, fields }, old?.id); seen.add(id);
    const fresh = !one('SELECT 1 FROM ledger WHERE item_id=? LIMIT 1', id);
    if (old && fresh && rest.cost !== undefined) sales.run('UPDATE items SET cost=? WHERE id=?', Math.round(rest.cost), id);
    return { created: !old, stock: qty > 0 && fresh ? { item_id: id, actual_qty: qty } : null, kept: qty > 0 && !fresh };
  }
  function customer(row, seen) {
    const code = text(row.code); const phone = text(row.phone); const name = text(row.name);
    const old = (code && one('SELECT * FROM customers WHERE code=?', code)) || (!code && phone && one("SELECT * FROM customers WHERE replace(phone,' ','')=?", phone.replace(/\s/g, ''))) || null;
    if (old && seen.has(old.id)) throw bad('Trùng với một dòng ở trên.');
    const group = text(row.group) ? config.customerGroups.find((g) => [g.id, g.label].some((x) => x.toLowerCase() === text(row.group).toLowerCase())) : null;
    if (text(row.group) && !group) throw bad(`Chưa có nhóm khách "${text(row.group)}".`);
    const given = Object.fromEntries(['code', 'name', 'contact', 'phone', 'email', 'address', 'tax_code', 'note'].filter((k) => text(row[k])).map((k) => [k, text(row[k])]));
    const id = saveCustomer({ group_id: config.customerGroups?.[0]?.id, ...old, active: old ? Boolean(old.active) : true, ...given, ...(!name && !old && phone && { name: phone }), ...(group && { group_id: group.id }), ...numbers(row, [['opening_receivable', 'Nợ đầu kỳ'], ['credit_limit', 'Hạn mức nợ'], ['term_days', 'Số ngày được nợ']]) }, old?.id);
    seen.add(id); return { created: !old };
  }

  function run(kind, body) {
    const read = { items: item, customers: customer }[kind]; if (!read) throw new HttpError(404, 'Không tìm thấy.');
    if (!Array.isArray(body.rows) || !body.rows.length) throw bad('Không có dòng nào để nhập.');
    if (body.rows.length > MAX) throw bad(`Mỗi lần nhập tối đa ${MAX.toLocaleString('vi-VN')} dòng.`);
    const wh = kind === 'items' ? one('SELECT id, name FROM warehouses WHERE active=1 AND id=?', body.warehouse_id ?? '') ?? one('SELECT id, name FROM warehouses WHERE active=1 ORDER BY code') : null;
    const result = { created: 0, updated: 0, stocked: 0, kept_stock: 0, errors: [] };
    try {
      tx(() => {
        const seen = new Set(); const stock = [];
        body.rows.forEach((row, i) => {
          try { const r = read(row ?? {}, seen); result[r.created ? 'created' : 'updated'] += 1; if (r.stock) stock.push(r.stock); if (r.kept) result.kept_stock += 1; } catch (error) { if (!(error instanceof HttpError)) throw error; result.errors.push({ row: i, message: error.message }); }
        });
        for (let i = 0; i < stock.length; i += 500) kho.completeDocument(kho.writeDocument({ type: 'count', warehouse_id: wh.id, note: 'Tồn đầu khi nhập danh sách hàng', lines: stock.slice(i, i + 500) }));
        result.stocked = stock.length; result.warehouse = wh?.name;
        if (body.dry) throw undo;
        if (result.errors.length && !body.skip_errors) throw bad(`Còn ${result.errors.length} dòng lỗi.`);
        if (!result.created && !result.updated) throw bad('Không có dòng nào nhập được.');
      });
    } catch (error) { if (error !== undo) throw error; return { status: 200, body: result, dry: true }; }
    return { status: 200, body: result };
  }
  return { run };
}
