// The menu of a phone, the same in every layout: a floating bar with selling in the middle, and a panel above it with all other pages.
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../../kit/icons';
import { Thumb, useExit } from '../../kit/motion';
import { Link } from '../../shared/router';
import { can } from '../../shared/session';
import { BASE } from '../../shared/site';
import { plainClick } from '../common/PageSheet';
import { useKeyboard, useLayer, type DockProps } from '../common/PhoneDock';
import { FindButton, useFinder } from './Finder';

const ICONS: Record<string, string> = { '/': 'home', '/bao-cao': 'chart', '/don-hang': 'order', '/bao-gia': 'quote', '/tra-hang': 'undo', '/giao-hang': 'truck', '/khach-hang': 'users', '/cong-no': 'money', '/thu-tien': 'check', '/chot-ca': 'clock', '/hang-hoa': 'box', '/bang-gia': 'tag', '/ton-kho': 'list', '/tai-khoan': 'users', '/nhat-ky': 'note', '/kho': 'home', '/nha-cung-cap': 'cart', '/cau-hinh': 'gear' };
function Panel({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null); useExit(ref, 180);
  useEffect(() => { const before = document.activeElement; ref.current?.focus({ preventScroll: true }); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); document.body.classList.add('panel-open');
    return () => { window.removeEventListener('keydown', key); document.body.classList.remove('panel-open'); if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); }; }, []);
  return <div className="rise-panel" role="dialog" aria-label="Mở trang khác" tabIndex={-1} ref={ref}>{children}</div>;
}
export default function PhoneBar({ sections, within, loc, me }: DockProps) {
  const { layer, open, close, go } = useLayer(); const hidden = useKeyboard(); const more = layer === 'more'; const [finder, find] = useFinder(sections, false);
  const has = (to: string) => sections.some((x) => x.links.some(([p]) => p === to)); const pick = (n: number, ...list: [string, string][]) => list.filter(([to]) => has(to)).slice(0, n);
  const left = pick(2, ['/', 'Tổng quan'], ['/don-hang', 'Đơn'], ['/giao-hang', 'Giao'], ['/ton-kho', 'Tồn kho']); const right = pick(1, ['/khach-hang', 'Khách'], ['/hang-hoa', 'Hàng']); const own = [...left, ...right].map(([to]) => to); const at = own.find(within);
  const tab = ([to, label]: [string, string]) => <Link key={to} to={to} aria-current={at === to ? 'page' : undefined} data-on={(!more && at === to) || undefined} onClickCapture={(e) => { if (more && plainClick(e)) { e.preventDefault(); e.stopPropagation(); if (loc === to) close(); else go(to); } }}><Icon name={ICONS[to]} size={23} />{label}</Link>;
  return <>{more && <div className="panel-dim" onClick={close} />}{more && <Panel onClose={close}><FindButton onClick={() => { close(); find(); }}>Tìm hàng, khách hoặc đơn</FindButton>
    <div className="more-pages">{sections.flatMap((x) => x.links.filter(([to]) => !own.includes(to)).map(([to, label]) => <a key={to} href={BASE + to} aria-current={within(to) ? 'page' : undefined} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); if (loc === to) close(); else go(to); } }}><span><Icon name={ICONS[to] ?? x.icon} size={23} /></span>{label}</a>))}</div><div className="panel-me">{me}</div></Panel>}
    <div className="dock" data-hidden={hidden || undefined}><nav className="tabbar" aria-label="Điều hướng nhanh">{left.map(tab)}{can('sell') && <Link to="/pos" className="sell-now" aria-label="Bán tại quầy"><span><Icon name="pos" size={25} /></span>Bán</Link>}{right.map(tab)}
      <button type="button" aria-haspopup="dialog" aria-expanded={more} data-on={more || !at || undefined} onClick={() => more ? close() : open('more')}><Icon name="menu" size={23} />Thêm</button><Thumb of="[data-on]" glass /></nav></div>{finder}</>;
}
