import { useEffect, useState, useCallback } from 'react';

export async function apiRaw(path, method = 'GET', data) {
  if (import.meta.env.VITE_STATIC) {
    const { localCall } = await import('./localApi.js');
    const out = await localCall(path, method, data);
    return { ok: out.status < 400, status: out.status, body: out.body };
  }
  const res = await fetch(path, { method, headers: data ? { 'Content-Type': 'application/json' } : undefined, body: data ? JSON.stringify(data) : undefined });
  const isJson = res.headers.get('content-type')?.includes('json');
  return { ok: res.ok, status: res.status, body: isJson ? await res.json().catch(() => ({})) : await res.text() };
}

export async function api(path, method = 'GET', data) {
  if (import.meta.env.VITE_STATIC) {
    const out = await apiRaw(path, method, data);
    if (!out.ok) throw Object.assign(Error(out.body.error ?? 'Có lỗi xảy ra.'), { status: out.status });
    return out.body;
  }
  const res = await fetch(path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(Error(out.error ?? 'Có lỗi xảy ra.'), { status: res.status });
  return out;
}

export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    api(path).then((data) => live && setState({ data, error: '' }))
      .catch((e) => live && setState((s) => ({ data: s.data, error: e.message })));
    return () => { live = false; };
  }, [path, tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

let currency = { symbol: '₫', decimals: 0 };
let qtyDecimals = 2;
export function setFormats(config) {
  currency = config.currency ?? currency;
  qtyDecimals = config.quantityDecimals ?? 0;
}
export const fmtMoney = (n) => (n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: currency.decimals ?? 0 });
export const fmtQty = (n) => (n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: qtyDecimals });
export const qtyStep = () => (qtyDecimals ? 1 / 10 ** qtyDecimals : 1);
export const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
export const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
export const normalize = (v) => (v ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
export const toLocalInput = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// tiny router
const listeners = new Set();
export function navigate(to) {
  window.history.pushState({}, '', to);
  listeners.forEach((fn) => fn());
  window.scrollTo(0, 0);
}
export function useLocation() {
  const [loc, setLoc] = useState(window.location.pathname + window.location.search);
  useEffect(() => {
    const update = () => setLoc(window.location.pathname + window.location.search);
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => { listeners.delete(update); window.removeEventListener('popstate', update); };
  }, []);
  return loc;
}

export const DOC_TYPES = {
  receipt: { label: 'Phiếu nhập', short: 'Nhập hàng', path: '/nhap-hang', verb: 'Nhập hàng' },
  issue: { label: 'Phiếu xuất', short: 'Xuất kho', path: '/xuat-kho', verb: 'Xuất kho' },
  transfer: { label: 'Phiếu chuyển kho', short: 'Chuyển kho', path: '/chuyen-kho', verb: 'Chuyển kho' },
  count: { label: 'Phiếu kiểm kho', short: 'Kiểm kho', path: '/kiem-kho', verb: 'Kiểm kho' },
  supplier_return: { label: 'Phiếu trả hàng nhập', short: 'Trả hàng nhập', path: '/tra-hang-nhap', verb: 'Trả hàng nhập' },
};
export const ORDER_STAGES = { draft: 'Nháp', confirmed: 'Chờ xuất kho', partial: 'Xuất một phần', delivered: 'Đã giao đủ', cancelled: 'Đã hủy' };
export const QUOTE_STAGES = { draft: 'Nháp', sent: 'Đã gửi', accepted: 'Đã thành đơn', expired: 'Hết hạn', rejected: 'Khách từ chối' };
export const PAYMENT = { unpaid: 'Chưa thu', partial: 'Thu một phần', paid: 'Đã thu đủ' };
export const SHIP = { pending: 'Chờ xử lý', handed: 'Đã bàn giao', shipping: 'Đang giao', delivered: 'Đã giao', failed: 'Giao thất bại', returned: 'Đã hoàn về', cancelled: 'Đã hủy' };
export const SHIP_ACTION = { handed: 'Bàn giao đơn vị giao', shipping: 'Bắt đầu giao', delivered: 'Đã giao xong', failed: 'Giao thất bại', returned: 'Nhận hàng hoàn về', cancelled: 'Hủy vận đơn' };
export const SHIP_TONES = { pending: 'gray', handed: 'blue', shipping: 'blue', delivered: 'green', failed: 'red', returned: 'amber', cancelled: 'gray' };
export const PICKING = { picking: 'Đang nhặt', picked: 'Đã nhặt đủ' };

// ---------- prices ----------
// A running price book of the customer, then of the customer's group.
export const bookFor = (books, c) => c && (books?.find((b) => b.running && b.customers.includes(c.id)) ?? books?.find((b) => b.running && b.groups.includes(c.group_id)));
export function bookPrice(item, book, rounding = 1) {
  if (!book) return item.price;
  return book.prices[item.id] ?? Math.round(item.price * (1 + book.percent / 100) / rounding) * rounding;
}
// With a price book the book is the final price; otherwise the group discount applies.
export const linePrice = (item, book, customer, config) => ({ unit_price: bookPrice(item, book, config.priceRounding),
  discount_pct: book ? 0 : config.customerGroups.find((g) => g.id === customer?.group_id)?.discount ?? 0 });
export const lineAmount = (l) => Math.round((Number(l.qty) || 0) * l.unit_price * (1 - (Number(l.discount_pct) || 0) / 100));
export const TONES = { draft: 'gray', confirmed: 'blue', partial: 'amber', delivered: 'green', cancelled: 'red', sent: 'blue', accepted: 'green', expired: 'amber', rejected: 'red', unpaid: 'red', paid: 'green' };
export const fmtDay = (day) => day ? day.split('-').reverse().join('/') : '';

// 1250000 -> "Một triệu hai trăm năm mươi nghìn đồng" (for printed receipts)
export function moneyWords(n) {
  const d = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const triple = (v, full) => {
    const h = Math.floor(v / 100); const t = Math.floor(v / 10) % 10; const u = v % 10; const out = [];
    if (h || full) out.push(d[h], 'trăm');
    if (t > 1) out.push(d[t], 'mươi'); else if (t === 1) out.push('mười'); else if (u && (h || full)) out.push('lẻ');
    if (u) out.push(u === 1 && t > 1 ? 'mốt' : u === 5 && t ? 'lăm' : d[u]);
    return out;
  };
  const say = (v, full) => {
    const out = [];
    const billions = Math.floor(v / 1e9); if (billions) out.push(...say(billions, false), 'tỷ');
    [[1e6, 'triệu'], [1e3, 'nghìn'], [1, '']].forEach(([unit, name]) => {
      const part = Math.floor(v / unit) % 1000;
      if (part) out.push(...triple(part, full || out.length > 0), name);
    });
    return out;
  };
  const text = (n ? say(Math.round(n), false) : ['không']).filter(Boolean).join(' ');
  return text[0].toUpperCase() + text.slice(1) + ' đồng';
}
export const STATUS = { draft: 'Phiếu tạm', completed: 'Hoàn thành', cancelled: 'Đã hủy' };

export async function downloadCsv(path, filename) {
  const out = await apiRaw(path);
  const url = URL.createObjectURL(new Blob([out.body], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
