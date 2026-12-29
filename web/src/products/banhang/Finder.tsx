// One search for everything: a page, something to start, an order, a customer or an item. Ctrl K opens it.
import { useEffect, useState, type ReactNode } from 'react';
import { items } from '../../domains/inventory/api';
import { customers, docs } from '../../domains/sales/api';
import { plain } from '../../kit/cells';
import { Icon } from '../../kit/icons';
import { Modal, Photo } from '../../kit/ui';
import { useApi } from '../../shared/api';
import { fmtMoney } from '../../shared/format';
import { navigate } from '../../shared/router';
import { can } from '../../shared/session';
import type { MenuSection } from '../common/sections';

interface Hit { key: string; to: string; title: string; note?: string; value?: string; mark: ReactNode }
function Finder({ sections, onClose, onPick }: { sections: MenuSection[]; onClose: () => void; onPick: (to: string) => void }) {
  const [q, setQ] = useState(''); const [at, setAt] = useState(0); const [asked, setAsked] = useState(''); const w = plain(q.trim()); useEffect(() => { const t = setTimeout(() => setAsked(q.trim()), 160); return () => clearTimeout(t); }, [q]); useEffect(() => setAt(0), [q]);
  const { data: orders } = useApi(asked.length > 1 && can('sell|money|stock|reports') ? docs('order', { q: asked, limit: 6 }) : null); const { data: people } = useApi(w && can('sell|money|reports') ? customers : null); const { data: goods } = useApi(w && can('sell|stock|prices|reports') ? items : null);
  const icon = (name: string) => <i><Icon name={name} size={19} /></i>; const has = (...parts: string[]) => plain(parts.join(' ')).includes(w);
  const start: Hit[] = can('sell') ? [{ key: 'pos', to: '/pos', title: 'Bán tại quầy', mark: icon('pos') }, { key: 'new', to: '/don-hang/moi', title: 'Tạo đơn hàng', mark: icon('plus') }, { key: 'quote', to: '/bao-gia/moi', title: 'Tạo báo giá', mark: icon('plus') }] : [];
  const pages = sections.flatMap((x) => x.links.map(([to, label]): Hit => ({ key: 'p' + to, to, title: label, note: x.links.length > 1 && x.label !== label ? x.label : '', mark: icon(x.icon) })));
  const groups: [string, Hit[]][] = [['Bắt đầu', start.filter((x) => has(x.title))], ['Đơn hàng', w && asked.length > 1 ? (orders?.rows ?? []).map((d) => ({ key: d.id, to: '/don-hang?open=' + d.id, title: d.customer_name, note: d.number, value: fmtMoney(d.net), mark: icon('order') })) : []],
    ['Khách hàng', w ? (people ?? []).filter((c) => has(c.name, c.phone, c.phone.replace(/\s/g, ''), c.code)).slice(0, 5).map((c) => ({ key: c.id, to: '/khach-hang?open=' + c.id, title: c.name, note: c.phone, value: c.receivable > 0 ? `nợ ${fmtMoney(c.receivable)}` : '', mark: icon('users') })) : []],
    ['Hàng hóa', w ? (goods ?? []).filter((i) => has(i.name, i.code, i.barcode)).slice(0, 5).map((i) => ({ key: i.id, to: '/hang-hoa?open=' + i.id, title: i.name, note: i.code, value: fmtMoney(i.price), mark: <Photo item={i} /> })) : []], ['Trang', pages.filter((x) => has(x.title, x.note ?? ''))]];
  const all = groups.flatMap(([, list]) => list); const now = all[Math.min(at, all.length - 1)];
  useEffect(() => { document.querySelector('.found [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return <Modal title="Tìm nhanh" className="finder" onClose={onClose}>
    <label className="finder-field"><Icon name="search" /><input autoFocus value={q} aria-label="Tìm nhanh" placeholder="Tìm hàng, khách, đơn hoặc tên trang" role="combobox" aria-expanded="true" aria-controls="found" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))); } if (e.key === 'Enter' && now) { e.preventDefault(); onPick(now.to); } }} /></label>
    <div className="found" id="found" role="listbox">{groups.map(([title, list]) => list.length > 0 && <section key={title}><h3>{title}</h3>{list.map((x) => <button key={x.key} type="button" role="option" aria-selected={x === now} onMouseMove={() => setAt(all.indexOf(x))} onClick={() => onPick(x.to)}>{x.mark}<span>{x.title}{x.note && <small>{x.note}</small>}</span>{x.value && <b>{x.value}</b>}</button>)}</section>)}
      {!all.length && <p className="empty">Không tìm thấy gì.</p>}</div></Modal>;
}
export function useFinder(sections: MenuSection[], key = true): [ReactNode, () => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!key) return undefined; const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!document.body.classList.contains('modal-open')) setOpen(true); } }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, [key]);
  return [open && <Finder sections={sections} onClose={() => setOpen(false)} onPick={(to) => { setOpen(false); navigate(to); }} />, () => setOpen(true)];
}
export const FindButton = ({ onClick, children }: { onClick: () => void; children: string }) => <button type="button" className="find" onClick={onClick}><Icon name="search" /><span>{children}</span><kbd>Ctrl K</kbd></button>;
