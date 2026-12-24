import { useEffect, useState, useCallback } from 'react';

// The app may live under a path of another site, such as /ban-hang. The server writes it into <base href>.
export const BASE = new URL(document.baseURI).pathname.replace(/\/$/, '');
export const asset = (url) => url?.startsWith('/') ? BASE + url : url;
export const uid = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); // randomUUID is missing on plain http in a shop's own network

const ROLE = 'flint-role'; const memo = (fn) => { try { return fn(); } catch { return null; } };
export const demoRole = () => memo(() => localStorage.getItem(ROLE)) ?? 'owner';
export const setDemoRole = (role) => { memo(() => localStorage.setItem(ROLE, role)); window.location.reload(); };
// App registers what to do when the server asks for a manager or for an open shift, and when the session has ended.
export const hooks = { need: null, signedOut: null };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function apiRaw(path, method = 'GET', data, key = '') {
  if (import.meta.env.VITE_STATIC) { const { localCall } = await import('./localApi.js'); const out = await localCall(path, method, data, { key, role: demoRole() }); return { ok: out.status < 400, status: out.status, body: out.body }; }
  const res = await fetch(BASE + path, { method, headers: { 'X-Demo-Role': demoRole(), ...(data && { 'Content-Type': 'application/json' }), ...(key && { 'Idempotency-Key': key }) }, body: data ? JSON.stringify(data) : undefined });
  const isJson = res.headers.get('content-type')?.includes('json');
  return { ok: res.ok, status: res.status, body: isJson ? await res.json().catch(() => ({})) : await res.text() };
}
// Every write carries a key, so a request that is sent again after a lost connection is saved once.
export async function api(path, method = 'GET', data, { key = method === 'GET' ? '' : uid() } = {}) {
  let payload = data;
  for (let tries = 0; ; ) {
    let out;
    try { out = await apiRaw(path, method, payload, key); } catch (error) {
      if (!(error instanceof TypeError) || tries >= 2) throw Error(error instanceof TypeError ? 'Mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm lại, dữ liệu không bị lưu hai lần.' : error.message);
      tries += 1; await wait(tries * 1200); continue;
    }
    if (method !== 'GET') forget();
    if (out.ok) return out.body;
    if (out.status === 401 && path !== '/api/login') hooks.signedOut?.();
    if (out.body.need && hooks.need) { const more = await hooks.need(out.body.need, out.body.error, Boolean(payload?.approve)); if (more) { payload = { ...data, ...more }; continue; } }
    throw Object.assign(Error(out.body.error ?? 'Có lỗi xảy ra.'), { status: out.status });
  }
}

// Lists and overviews seen before show at once while the fresh copy loads. Single documents always load first, because forms start from them.
const kept = new Map(); let version = 0;
const keeps = (path) => /^\/api\/(sales\/(overview|stock)|[\w-]+)(\?|$)/.test(path ?? '');
const forget = () => { kept.clear(); version += 1; };
export function useApi(path, deps = []) {
  const [state, setState] = useState(() => ({ data: kept.get(path) ?? null, error: '' }));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    let live = true; const asked = version; if (kept.has(path)) setState({ data: kept.get(path), error: '' });
    api(path).then((data) => { if (keeps(path) && asked === version) { if (kept.size > 60) kept.clear(); kept.set(path, data); } if (live) setState({ data, error: '' }); })
      .catch((e) => live && setState((s) => ({ data: s.data, error: e.message })));
    return () => { live = false; };
  }, [path, tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

// What the signed-in person may do. The server decides again on every request; this only hides what would be refused.
let me = { role: 'owner', can: [] };
export const setMe = (user) => { me = user ?? me; };
export const can = (rule) => me.role === 'owner' || rule.split('|').some((part) => part.split('&').every((p) => me.can.includes(p)));

let currency = { symbol: '₫', decimals: 0 };
let qtyDecimals = 2;
// 'side' keeps the menu on the left, 'top' puts it in a bar above the page with the filters of a list on the left.
let layout = 'side';
export const topMenu = () => layout === 'top';
export function setFormats(config) {
  layout = config.layout === 'top' ? 'top' : 'side'; document.documentElement.dataset.layout = layout;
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
const here = () => (window.location.pathname.slice(BASE.length) || '/') + window.location.search;
export const navigateSoft = () => listeners.forEach((fn) => fn()); // after replaceUrl
export const replaceUrl = (to) => window.history.replaceState({}, '', BASE + to);
export function navigate(to) {
  window.history.pushState({}, '', BASE + to);
  listeners.forEach((fn) => fn());
  window.scrollTo(0, 0);
}
export function useLocation() {
  const [loc, setLoc] = useState(here());
  useEffect(() => {
    const update = () => setLoc(here());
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

export * from './price.js';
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
