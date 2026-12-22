// One open tab at the till, its totals and the per-browser settings.
import { lineAmount, uid } from '../lib.js';

export const TYPES = { sale: 'Phiếu', order: 'Đặt trước', return: 'Trả hàng' };
export const MAX_BILLS = 8;
export const DEFAULTS = { autoPrint: false, multiPick: false, newestFirst: false, cards: true, stock: true };

export const blank = (bills, type = 'sale', more = {}) => ({ key: uid(), req: uid(), type, n: Math.max(0, ...bills.filter((b) => b.type === type).map((b) => b.n)) + 1,
  customer_id: '', book: 'auto', lines: [], discount: 0, unit: 'đ', tax: null, fee: 0, note: '', ship: null, expected_at: '', order: null, method: '', given: null, split: null, open: [], ...more });
export const billName = (b) => b.order ? `${b.type === 'return' ? 'Trả ' : ''}${b.order.number}` : `${TYPES[b.type]} ${b.n}`;

export function totals(bill, lines, config) {
  const subtotal = lines.reduce((s, l) => s + lineAmount(l), 0);
  const discount = bill.unit === '%' ? Math.round(subtotal * Math.min(100, bill.discount) / 100) : Math.min(bill.discount, subtotal);
  const rate = bill.tax ?? config.defaultTaxRate ?? 0; const tax = Math.round((subtotal - discount) * rate / 100);
  const total = subtotal - discount + tax + bill.fee;
  return { subtotal, discount, rate, tax, total, due: Math.max(0, total - (bill.order?.paid ?? 0)), count: lines.reduce((s, l) => s + (Number(l.qty) || 0), 0) };
}

// A stored order becomes a tab: the till keeps its prices and finishes the same document.
export const fromOrder = (d) => ({ type: 'sale', order: { id: d.id, number: d.number, paid: d.paid, occurred_at: d.occurred_at, channel: d.channel, address: d.address, term_days: d.term_days, warehouse_id: d.warehouse_id, salesperson: d.salesperson, status: d.status, rev: d.rev },
  customer_id: d.customer_id, book: d.book_id || 'none', discount: d.discount, unit: 'đ', tax: d.tax_rate, fee: d.fee, note: d.note, expected_at: d.expected_at,
  lines: d.lines.map(({ item_id, qty, unit_price, discount_pct, note }) => ({ item_id, qty, unit_price, discount_pct, note, fixed: true })) });

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
export const store = (config) => ({ load: () => read('flint-pos:v3:' + config.brand.name), save: (v) => write('flint-pos:v3:' + config.brand.name, v) });
