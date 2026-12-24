import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { Thumb, useExit } from './motion.jsx';
import { api, asset, BASE, navigate, fmtQty, fmtMoney, normalize, topMenu } from './lib.js';

export function Link({ to, children, className, ...rest }) {
  return <a href={BASE + to} className={className} {...rest} onClick={(e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); navigate(to);
  }}>{children}</a>;
}

// Pages of one section share a heading: the current page is the title, its neighbours sit beside it.
export const Section = createContext(null);
// With the menu on top the search box of a list sits in the page heading, between the title and the buttons.
function useHeadSlot() {
  const [slot, setSlot] = useState(null);
  useLayoutEffect(() => { if (topMenu()) setSlot(document.querySelector('.head-search')); }, []);
  return slot;
}
// A row of tabs wider than the phone starts at the chosen one.
function useInView(of, deps) { const ref = useRef(null); useLayoutEffect(() => { const row = ref.current; const on = row?.querySelector(of); if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; }, deps); return ref; }
export function PageHead({ title, children, sub }) {
  const row = useInView('[aria-current]', []);
  const section = useContext(Section); const here = section?.links.length > 1 && section.links.some(([to]) => to === section.path);
  return <div className="page-head">
    <div><h1>{here ? section.links.find(([to]) => to === section.path)[1] : title}</h1>{sub && <p className="muted">{sub}</p>}</div>
    {topMenu() && <div className="head-search" />}
    {children && <div className="page-actions">{children}</div>}
    {here && <nav className="heads" ref={row} aria-label={section.label}>{section.links.map(([to, label]) => <Link key={to} to={to} aria-current={to === section.path ? 'page' : undefined}>{label}</Link>)}</nav>}
  </div>;
}

export function Modal({ title, onClose, children, wide, footer, sheet, sub }) {
  const ref = useRef(null); const shell = useRef(null); useExit(shell, 170); const [prev] = useState(() => document.activeElement); // before a field with autoFocus takes it
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const me = ref.current; const stack = () => [...document.querySelectorAll('.overlay:not([data-ghost]) .modal')];
    const onKey = (e) => { // only the top dialog closes and keeps the focus inside
      if (stack().at(-1) !== me) return;
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const all = [...me.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')].filter((el) => el.offsetParent); const at = document.activeElement;
      const [edge, to] = e.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]];
      if (to && (at === edge || (at === me && e.shiftKey) || !me.contains(at))) { e.preventDefault(); to.focus(); }
    };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => { window.removeEventListener('keydown', onKey); if (stack().filter((m) => m !== me).length === 0) document.body.classList.remove('modal-open'); prev?.focus?.(); };
  }, []);
  return createPortal(<div className={'overlay' + (sheet ? ' side-sheet' : '')} ref={shell} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
      <div className="modal-head"><div><h2>{title}</h2>{sub}</div><button className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="close" size={16} /></button></div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </div>
  </div>, document.body);
}

// Whatever opens over the page: a menu, a result list, a panel. It grows out of its button and fades when it goes.
export function Drop({ as: Tag = 'div', className = '', ...rest }) { const ref = useRef(null); useExit(ref); return <Tag ref={ref} className={'drop-in ' + className} {...rest} />; }

// Secondary actions: [{ label, onClick, danger }]
export function Menu({ items, label = 'Thao tác khác' }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const list = items.filter(Boolean);
  return list.length > 0 && <div className="menu" ref={ref} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.nativeEvent.stopImmediatePropagation(); setOpen(false); } }}>
    <button type="button" className="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
    {open && <Drop className="menu-list" role="menu">{list.map((i) => <button key={i.label} type="button" role="menuitem" className={i.danger ? 'danger' : ''} onClick={() => { setOpen(false); i.onClick(); }}>{i.label}</button>)}</Drop>}</div>;
}

export function Meter({ value, tone = '' }) {
  return <span className={'meter ' + tone} role="img" aria-label={value + '%'}><span style={{ width: value + '%' }} /></span>;
}

// Product picture, or the icon of its category
// A picture shown before is drawn together with its row instead of popping in after it.
const drawn = new Set();
export function Photo({ item, config, className = '' }) {
  return item?.image ? <img className={'photo ' + className} src={asset(item.image)} alt="" loading={drawn.has(item.image) ? 'eager' : 'lazy'} decoding={drawn.has(item.image) ? 'sync' : 'async'} onLoad={() => drawn.add(item.image)} draggable="false" />
    : <span className={'photo blank ' + className}><Icon name={config?.categoryIcons?.[item?.category] ?? 'box'} size={24} /></span>;
}

export function Tabs({ tabs, value, onChange, label }) {
  const row = useInView('[aria-selected="true"]', [value]);
  return <div className="tabs" ref={row} role="tablist" aria-label={label}>{tabs.map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}>{l}{n !== undefined && <span>{n}</span>}</button>)}<Thumb /></div>;
}

// Lists show the newest part first; the rest is loaded on request.
export function More({ shown = 0, count = 0, onMore }) {
  return count > shown && <p className="more"><span className="muted">Đang hiện {shown.toLocaleString('vi-VN')} trong {count.toLocaleString('vi-VN')}</span> <button type="button" className="linkish" onClick={onMore}>Xem thêm</button></p>;
}

// The first cell of a table row that opens something, so that the keyboard can reach it too.
export const Open = ({ children }) => <button type="button" className="row-open">{children}</button>;

export function Badge({ tone = 'gray', children }) {
  return <span className={'badge ' + tone}>{children}</span>;
}
export const statusTone = { draft: 'amber', completed: 'green', cancelled: 'red' };

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Field({ label, children, hint, wide }) {
  return <label className={'field' + (wide ? ' wide' : '')}><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>;
}

export function Search({ value, onChange, placeholder = 'Tìm kiếm…' }) {
  return <label className="search"><span className="sr-only">{placeholder}</span>
    <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  </label>;
}

export function Stat({ label, value, tone, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag className={'stat ' + (tone ?? '')} onClick={onClick}><span>{label}</span><strong>{value}</strong></Tag>;
}

export function MoneyInput({ value, onChange, ...rest }) {
  const [text, setText] = useState(value ? fmtMoney(value) : '');
  useEffect(() => { if (Number(text.replace(/\D/g, '')) !== value) setText(value ? fmtMoney(value) : ''); }, [value]);
  return <input inputMode="numeric" {...rest} value={text} onChange={(e) => {
    const n = Number(e.target.value.replace(/\D/g, '')) || 0;
    setText(n ? fmtMoney(n) : ''); onChange(n);
  }} />;
}

export function ItemPicker({ onPick, warehouseId, exclude = [], sale }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [all, setAll] = useState(null);
  useEffect(() => { api((sale ? '/api/sales/stock' : '/api/stock') + (warehouseId ? '?warehouse=' + warehouseId : '')).then(setAll).catch(() => setAll([])); }, [warehouseId]);
  useEffect(() => {
    if (!all) return;
    const k = normalize(q.trim());
    setItems(all.filter((i) => !exclude.includes(i.id) && (!k || normalize(i.code + ' ' + i.name).includes(k))).slice(0, 12));
    setActive(0);
  }, [q, all, exclude.join()]);
  const pick = (item) => { onPick(item); setQ(''); setOpen(false); };
  return <div className="picker">
    <input value={q} placeholder={'Tìm hàng để thêm vào phiếu' + (window.matchMedia('(hover: hover)').matches ? ' (F3)' : '')} aria-label="Thêm hàng vào phiếu" id="item-picker"
      onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
      onChange={(e) => { setQ(e.target.value); setOpen(true); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
        if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
        if (e.key === 'Enter' && items[active]) { e.preventDefault(); pick(items[active]); }
      }} />
    {open && items.length > 0 && <Drop as="ul" className="picker-list with-photo" role="listbox">
      {items.map((i, idx) => <li key={i.id} role="option" aria-selected={idx === active} className={idx === active ? 'active' : ''}
        onMouseDown={(e) => { e.preventDefault(); pick(i); }}>
        <Photo item={i} /><span><b>{i.code}</b> {i.name}</span>
        {sale ? <span className="muted">Bán được <b className={i.available <= 0 ? 'text-danger' : ''}>{fmtQty(i.available)}</b> {i.unit} · {fmtMoney(i.price)}</span>
          : <span className="muted">Tồn {fmtQty(i.qty)} {i.unit} · Vốn {fmtMoney(i.cost)}</span>}
      </li>)}
    </Drop>}
  </div>;
}

// Searchable single choice; options: [{ id, label, sub }]
export function Combo({ value, options, onPick, placeholder, label, autoFocus, id }) {
  const [q, setQ] = useState(null); const [active, setActive] = useState(0);
  const chosen = options.find((o) => o.id === value);
  const list = q === null ? [] : options.filter((o) => normalize(o.label + ' ' + (o.sub ?? '')).includes(normalize(q.trim()))).slice(0, 30);
  const pick = (o) => { onPick(o.id); setQ(null); }; const box = useRef(null);
  useEffect(() => { box.current?.querySelector('li.active')?.scrollIntoView({ block: 'nearest' }); }, [active]);
  useLayoutEffect(() => { // the list ends inside the dialog or panel it opens in, instead of being cut off by it
    const list = box.current?.querySelector('.choices:not([data-ghost])'); if (!list) return;
    let frame = box.current.parentElement; while (frame && !/auto|scroll|hidden/.test(getComputedStyle(frame).overflowY)) frame = frame.parentElement;
    const end = Math.min(window.innerHeight, frame && frame !== document.body ? frame.getBoundingClientRect().bottom : Infinity); const room = end - box.current.getBoundingClientRect().bottom - 14;
    list.style.maxHeight = Math.min(340, Math.max(150, room)) + 'px';
  }, [q === null]);
  return <div className="combo" ref={box}>
    <input id={id} role="combobox" aria-expanded={q !== null} aria-label={label} autoFocus={autoFocus} placeholder={placeholder} value={q ?? chosen?.label ?? ''}
      onFocus={() => { setQ(''); setActive(0); }} onBlur={() => setTimeout(() => setQ(null), 150)} onChange={(e) => { setQ(e.target.value); setActive(0); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
        if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
        if (e.key === 'Enter') { e.preventDefault(); if (list[active]) { pick(list[active]); e.currentTarget.blur(); } }
        if (e.key === 'Escape' && q !== null) { e.stopPropagation(); e.currentTarget.blur(); }
      }} />
    {q !== null && <Drop as="ul" className="picker-list choices" role="listbox">{list.map((o, i) => <li key={o.id} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
      onMouseDown={(e) => { e.preventDefault(); pick(o); document.activeElement.blur(); }}><span>{o.label}</span><span className="muted">{o.sub}</span></li>)}
      {!list.length && <li className="muted">Không tìm thấy</li>}</Drop>}
  </div>;
}

export function useToast() {
  const [toast, setToast] = useState(null);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t); }, [toast]);
  return [toast && <Drop key={toast.at} className={'toast ' + (toast.tone ?? '')} role="status"><Icon name={toast.tone === 'error' ? 'close' : 'check'} size={18} />{toast.text}</Drop>, (text, tone) => setToast({ text, tone, at: Date.now() })];
}

// ---------- filters ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const DATE_PRESETS = [
  ['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày qua'], ['30d', '30 ngày qua'],
  ['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['custom', 'Tùy chọn'],
];
// Returns [fromIso, toIso) for a daterange value { preset, from, to } (from/to as yyyy-mm-dd).
export function dateRange(v) {
  if (!v?.preset) return [];
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const day = (n) => new Date(t.getTime() + n * 864e5);
  const map = {
    today: [t, day(1)], yesterday: [day(-1), t], '7d': [day(-6), day(1)], '30d': [day(-29), day(1)],
    month: [new Date(t.getFullYear(), t.getMonth(), 1), day(1)],
    lastmonth: [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 1)],
    custom: [v.from ? new Date(v.from + 'T00:00') : null, v.to ? new Date(new Date(v.to + 'T00:00').getTime() + 864e5) : null],
  };
  return (map[v.preset] ?? []).map((d) => d?.toISOString());
}
export const isSet = (f, v) => f.type === 'daterange' ? Boolean(v?.preset && (v.preset !== 'custom' || v.from || v.to)) : f.type === 'check' ? Boolean(v) : v !== undefined && v !== '';
function display(f, v) {
  if (f.type === 'check') return f.label;
  if (f.type === 'daterange') {
    if (v.preset !== 'custom') return DATE_PRESETS.find(([k]) => k === v.preset)?.[1];
    const fmt = (s) => s ? s.split('-').reverse().slice(0, 2).join('/') : '…';
    return `${fmt(v.from)} – ${fmt(v.to)}`;
  }
  return f.options.find(([k]) => k === v)?.[1] ?? v;
}

// The filters of a list, shown in the panel under the search box or in the column beside the list.
export function FilterFields({ fields, values, set }) {
  return fields.map((f) => <div key={f.key} className="filter-field">
    {f.type !== 'check' && <span className="filter-label">{f.label}</span>}
    {f.type === 'select' && <select aria-label={f.label} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}>
      <option value="">{f.all ?? 'Tất cả'}</option>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
    {f.type === 'segmented' && <div className="pills">
      {[['', f.all ?? 'Tất cả'], ...f.options].map(([k, l]) => <button type="button" key={k} aria-pressed={(values[f.key] ?? '') === k} onClick={() => set(f.key, k)}>{l}</button>)}</div>}
    {f.type === 'check' && <label className="check"><input type="checkbox" checked={Boolean(values[f.key])} onChange={(e) => set(f.key, e.target.checked)} /> {f.label}</label>}
    {f.type === 'daterange' && <>
      <div className="pills">{DATE_PRESETS.map(([k, l]) => <button type="button" key={k} aria-pressed={values[f.key]?.preset === k}
        onClick={() => set(f.key, values[f.key]?.preset === k ? null : { ...values[f.key], preset: k })}>{l}</button>)}</div>
      {values[f.key]?.preset === 'custom' && <div className="date-pair">
        <input type="date" aria-label="Từ ngày" value={values[f.key].from ?? ''} onChange={(e) => set(f.key, { ...values[f.key], from: e.target.value })} />
        <span>–</span>
        <input type="date" aria-label="Đến ngày" value={values[f.key].to ?? ''} onChange={(e) => set(f.key, { ...values[f.key], to: e.target.value })} />
      </div>}
    </>}
  </div>);
}
export const noFilters = (fields) => Object.fromEntries(fields.map((f) => [f.key, f.type === 'daterange' ? null : f.type === 'check' ? false : '']));

export function FilterBar({ q, onQ, placeholder = 'Tìm kiếm…', fields, values, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  const set = (key, v) => onChange({ ...values, [key]: v });
  const active = fields.filter((f) => isSet(f, values[f.key]));
  const clearAll = () => onChange(noFilters(fields));
  const slot = useHeadSlot();
  const bar = <div className="filterbar" ref={ref}>
    <div className="searchbox">
      <input type="search" value={q} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onQ(e.target.value)} />
      <button type="button" className={'filter-btn' + (active.length ? ' on' : '')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12l-4.6 5.4V13l-2.8 1V8.4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
        Bộ lọc{active.length > 0 && <span className="count">{active.length}</span>}
      </button>
      {open && <Drop className="filter-panel" role="dialog" aria-label="Bộ lọc">
        <FilterFields fields={fields} values={values} set={set} />
        <div className="filter-foot">
          <button type="button" className="button" disabled={!active.length} onClick={clearAll}>Xóa bộ lọc</button>
          <button type="button" className="button primary" onClick={() => setOpen(false)}>Xong</button>
        </div>
      </Drop>}
    </div>
    {active.length > 0 && <div className="filter-chips">
      {active.map((f) => <span key={f.key} className="filter-chip">{f.type === 'check' ? '' : f.label + ': '}<b>{display(f, values[f.key])}</b>
        <button type="button" aria-label={'Bỏ lọc ' + f.label} onClick={() => set(f.key, f.type === 'daterange' ? null : f.type === 'check' ? false : '')}><Icon name="close" size={16} /></button></span>)}
      {active.length > 1 && <button type="button" className="linkish" onClick={clearAll}>Xóa tất cả</button>}
    </div>}
  </div>;
  return slot ? createPortal(bar, slot) : bar;
}
export { ymd };
