import React, { useEffect, useRef, useState } from 'react';
import { api, useApi, fmtMoney, fmtDateTime, fmtDay, navigate, ORDER_STAGES, TONES, SHIP, SHIP_TONES } from '../lib.js';
import { Badge, Drop, Empty, Modal, Search, Tabs } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { DEFAULTS } from './bill.js';

export function Burger({ groups }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); window.addEventListener('keydown', esc); return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className="burger" ref={ref}><button className="icon-btn" aria-label="Mở menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} size={22} /></button>
    {open && <Drop className="burger-menu" role="menu">{groups.map((items, i) => <div key={i}>{items.filter(Boolean).map((item, n) => { if (!Array.isArray(item)) return React.cloneElement(item, { key: n }); const [icon, label, onClick, side, off] = item; return <button key={label} role="menuitem" disabled={off} onClick={() => { setOpen(false); onClick(); }}><Icon name={icon} /><span>{label}</span>{side && <small>{side}</small>}</button>; })}</div>)}</Drop>}</div>;
}

const LISTS = { invoice: ['Hóa đơn', '/api/orders?stage=delivered', '/don-hang?stage=delivered'], order: ['Đơn đặt hàng', '/api/orders?stage=open', '/don-hang?stage=open'], shipment: ['Vận đơn', '/api/shipments?', '/giao-hang'], return: ['Phiếu trả', '/api/returns?', '/tra-hang'] };
// Recent documents without leaving the till
export function Recent({ first, returning, config, onClose, onReturn, onProcess, onPrint }) {
  const [tab, setTab] = useState(first); const [q, setQ] = useState(''); const [error, setError] = useState('');
  const { data } = useApi(`${LISTS[tab][1]}${LISTS[tab][1].endsWith('?') ? '' : '&'}q=${encodeURIComponent(q)}`, [tab]);
  const rows = data?.rows && (tab === 'shipment' ? data.rows[0]?.recipient !== undefined || !data.rows.length : tab === 'return' ? data.rows[0]?.debt_offset !== undefined || !data.rows.length : data.rows[0]?.kind === 'order' || !data.rows.length) ? data.rows.slice(0, 60) : null;
  const act = (fn) => async () => { setError(''); try { await fn(); } catch (e) { setError(e.message); } };
  return <Modal wide title={returning ? 'Chọn hóa đơn khách trả hàng' : 'Chứng từ gần đây'} onClose={onClose} footer={<button className="button" onClick={() => navigate(LISTS[tab][2])}>Đi tới trang quản lý</button>}>
    {!returning && <Tabs label="Loại chứng từ" value={tab} onChange={(k) => { setTab(k); setQ(''); }} tabs={Object.entries(LISTS).map(([k, [l]]) => [k, l])} />}
    <Search value={q} onChange={setQ} placeholder={tab === 'shipment' ? 'Tìm số vận đơn, mã, người nhận' : 'Tìm số đơn, tên khách, SĐT'} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <ul className="recent">{rows?.map((d) => <li key={d.id}>
      <div><b>{d.number}</b><small>{fmtDateTime(d.occurred_at)}</small></div>
      <div>{tab === 'shipment' ? d.recipient : d.customer_name}<small>{tab === 'shipment' ? [d.carrier, d.tracking].filter(Boolean).join(' · ') || d.address : tab === 'return' ? `${d.order_number} · ${d.reason}` : tab === 'order' ? (d.expected_at ? 'Hẹn giao ' + fmtDay(d.expected_at) : d.warehouse_name) : d.salesperson}</small></div>
      <div className="recent-state">{tab === 'shipment' ? <Badge tone={SHIP_TONES[d.status]}>{SHIP[d.status]}</Badge> : tab === 'return' ? <Badge tone={d.cancelled ? 'red' : d.pending ? 'amber' : 'green'}>{d.cancelled ? 'Đã hủy' : d.pending ? 'Chờ hoàn tiền' : 'Đã xong'}</Badge> : tab === 'order' ? <Badge tone={TONES[d.stage]}>{ORDER_STAGES[d.stage]}</Badge> : d.returned ? <Badge tone="amber">{d.returned === 'all' ? 'Đã trả hết' : 'Có trả hàng'}</Badge> : d.remaining > 0 ? <Badge tone="red">Còn nợ</Badge> : <Badge tone="green">Đã thu đủ</Badge>}</div>
      <b className="num">{fmtMoney(tab === 'shipment' ? d.cod : d.total)}{tab === 'shipment' && <small>thu hộ</small>}</b>
      <div className="recent-act">
        {tab === 'invoice' && !returning && <button className="button compact" onClick={act(async () => onPrint(await api('/api/orders/' + d.id)))}>In lại</button>}
        {tab === 'invoice' && <button className="button compact" disabled={d.returned === 'all'} onClick={() => onReturn(d)}>Trả hàng</button>}
        {tab === 'order' && (d.stage === 'confirmed' ? <button className="button compact" onClick={act(async () => onProcess(await api('/api/orders/' + d.id)))}>Xử lý đơn</button> : <button className="button compact" onClick={() => navigate('/don-hang?open=' + d.id)}>Xem đơn</button>)}
        {tab === 'shipment' && <button className="button compact" onClick={() => navigate('/giao-hang?open=' + d.id)}>Xem</button>}
        {tab === 'return' && <button className="button compact" onClick={() => navigate('/tra-hang?open=' + d.id)}>Xem</button>}</div></li>)}</ul>
    {rows && !rows.length && <Empty>Không có chứng từ phù hợp.</Empty>}
  </Modal>;
}

const OPTIONS = [['autoPrint', 'Tự in phiếu sau khi hoàn tất'], ['multiPick', 'Giữ danh sách tìm hàng mở để chọn nhiều món liền'], ['newestFirst', 'Món mới chọn nằm trên cùng'], ['cards', 'Hiện thẻ hàng có ảnh'], ['stock', 'Báo hàng sắp hết trên thẻ']];
export function Options({ settings, onChange, onClose }) {
  return <Modal title="Tùy chọn trang bán" onClose={onClose} footer={<><button className="button" onClick={() => onChange(DEFAULTS)}>Về mặc định</button><button className="button primary" onClick={onClose}>Xong</button></>}>
    <div className="option-list">{OPTIONS.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={settings[k]} onChange={(e) => onChange({ ...settings, [k]: e.target.checked })} />{l}</label>)}</div>
    <p className="muted small">Lưu riêng cho máy này.</p></Modal>;
}

export const SHORTCUTS = [['F3', 'Tìm hàng, quét mã vạch'], ['F4', 'Chọn khách hàng'], ['F6', 'Mở phiếu mới'], ['F8', 'Nhập tiền khách đưa'], ['F9', 'Hoàn tất thanh toán'], ['Enter', 'Thêm món đang chọn'], ['Esc', 'Đóng danh sách']];
export function Shortcuts({ onClose }) {
  return <Modal title="Phím tắt" onClose={onClose}><dl className="shortcuts">{SHORTCUTS.map(([k, l]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{l}</dd></div>)}</dl>
    <p className="muted small">Hóa đơn in khổ 80 mm. Chọn máy in mặc định trong hộp thoại in của trình duyệt.</p></Modal>;
}
