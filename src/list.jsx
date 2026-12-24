// Every list page is one panel: tabs and search on top, rows, then the sums.
// A column says what it is (title, cell, num, foot) and where it goes on a phone: at = main | end | sub | side | more; without `at` it stays on the desktop.
import React from 'react';
import { fmtDate, fmtMoney, topMenu } from './lib.js';
import { FilterBar, FilterFields, isSet, More, noFilters, Photo, Tabs } from './ui.jsx';
import { Icon } from './icons.jsx';

const LOADING = Array.from({ length: 6 }, (_, i) => i);
export function List({ name, columns, rows, error, onOpen, group, tabs, search, none, count = 0, onMore, foot, head }) {
  const filtered = Boolean(search && (search.q || search.fields.some((f) => isSet(f, search.values[f.key])))) || Boolean(tabs?.value);
  const clear = () => { search?.onQ(''); search?.onChange(noFilters(search.fields)); tabs?.onChange(''); };
  const cols = [...(topMenu() && group && rows?.[0]?.number ? PAPER : []), ...columns.filter(Boolean)]; const groups = group && rows ? split(rows, group) : [{ key: '', rows: rows ?? [] }];
  const cls = (c) => [c.num && 'num', c.at ? 'at-' + c.at : 'desk', c.className].filter(Boolean).join(' ');
  const panel = <section className={'list ' + (name ?? '')}>
    {head}
    {(tabs || search) && <div className="list-tools">{tabs && <Tabs {...tabs} />}{search && <FilterBar {...search} />}</div>}
    {error && <p className="form-error list-error">{error}</p>}
    {!rows && !error && <div className="list-wait" data-wait aria-label="Đang tải">{LOADING.map((i) => <i key={i} />)}</div>}
    {rows?.length > 0 && <div className="list-scroll"><table><thead><tr>{cols.map((c) => <th key={c.key} className={cls(c)} style={{ width: c.width }}>{c.title}</th>)}</tr></thead>
      {groups.map((g) => <tbody key={g.key}>{g.label && <tr className="group"><th colSpan={cols.length} scope="rowgroup"><span>{g.label}</span>{g.note && <small>{g.note}</small>}</th></tr>}
        {g.rows.map((r) => <tr key={r.id} className={'row' + (onOpen ? ' opens' : '') + (r.dim ? ' dim' : '')} tabIndex={onOpen ? 0 : undefined} onClick={onOpen && (() => onOpen(r))} onKeyDown={onOpen && ((e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(r); })}>
          {cols.map((c) => <td key={c.key} className={cls(c)}>{c.cell(r)}</td>)}</tr>)}</tbody>)}</table></div>}
    {rows && !rows.length && <div className="list-none"><span><Icon name={filtered ? 'search' : none.icon ?? 'doc'} size={26} /></span><b>{filtered ? 'Không tìm thấy kết quả' : none.title}</b>
      <p>{filtered ? 'Thử từ khóa khác hoặc bỏ bớt điều kiện lọc.' : none.note}</p>{filtered ? <button type="button" className="button" onClick={clear}>Xóa bộ lọc</button> : none.action}</div>}
    <More shown={rows?.length} count={count} onMore={onMore} />
    {rows?.length > 0 && foot && <footer className="list-foot"><b>{foot[0]}</b>{foot.slice(1).filter(Boolean).map(([label, value, tone]) => <span key={label}>{label} <b className={tone}>{value}</b></span>)}</footer>}
  </section>;
  return topMenu() && (tabs || search?.fields.length) ? <div className="list-page"><FilterSide tabs={tabs} search={search} onClear={filtered ? clear : null} />{panel}</div> : panel;
}
// With the menu on top: number and time get their own columns, and the filters stand open beside the list.
const PAPER = [{ key: 'no', title: 'Mã', className: 'paper', cell: (r) => <b>{r.number}</b> }, { key: 'when', title: 'Thời gian', className: 'paper', cell: (r) => shortTime(r.occurred_at ?? r.at ?? r.opened_at) }];
const shortTime = (iso) => { const date = fmtDate(iso); return `${date.endsWith('/' + new Date().getFullYear()) ? date.slice(0, 5) : date} ${clock(iso)}`; };
function FilterSide({ tabs, search, onClear }) {
  return <aside className="filter-side" aria-label="Bộ lọc">
    {tabs && <div className="filter-field"><span className="filter-label">{tabs.label}</span><div className="filter-list">{tabs.tabs.map(([k, l, n]) => <button key={k} type="button" aria-pressed={tabs.value === k} onClick={() => tabs.onChange(k)}>{l}{n !== undefined && <span>{n}</span>}</button>)}</div></div>}
    {search && <FilterFields fields={search.fields} values={search.values} set={(k, v) => search.onChange({ ...search.values, [k]: v })} />}
    {onClear && <button type="button" className="button" onClick={onClear}>Xóa bộ lọc</button>}
  </aside>;
}
function split(rows, group) {
  const out = []; for (const r of rows) { const [key, label] = group.of(r); const last = out.at(-1); if (last?.key === key) last.rows.push(r); else out.push({ key, label, rows: [r] }); }
  return out.map((g, i) => ({ ...g, note: group.note && !(group.partial && i === out.length - 1) && g.rows.length > 1 ? group.note(g.rows) : '' })); // one row needs no sum; the last day may go on in the part not loaded yet
}

const DAY = 864e5; const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export function dayName(iso) {
  const date = fmtDate(iso); const now = Date.now();
  return date === fmtDate(new Date(now).toISOString()) ? 'Hôm nay' : date === fmtDate(new Date(now - DAY).toISOString()) ? 'Hôm qua' : `${WEEKDAYS[new Date(iso).getDay()]}, ${date}`;
}
export const byDay = (note, partial) => ({ of: (r) => [fmtDate(r.occurred_at ?? r.at ?? r.opened_at), dayName(r.occurred_at ?? r.at ?? r.opened_at)], note, partial });
export const clock = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
export function ago(iso) { if (!iso) return ''; const n = Math.floor((Date.now() - new Date(iso)) / DAY); return ['Hôm nay', 'Hôm qua'].includes(dayName(iso)) ? dayName(iso) : n < 31 ? `${Math.max(2, n)} ngày trước` : fmtDate(iso); }

// ---------- cells ----------
export const under = (number, rest) => <><span className="paper-no">{number}{rest && ' · '}</span>{rest}</>; // the number has its own column when the menu is on top
export const Lead = ({ title, sub, tag }) => <div className="lead"><div><b>{title}</b>{tag}</div>{sub && <small>{sub}</small>}</div>;
const initials = (name) => { const w = name.trim().split(/\s+/); return (w.length > 1 ? w.at(-2)[0] + w.at(-1)[0] : w[0].slice(0, 2)).toUpperCase(); };
export const Person = ({ name, ...rest }) => <div className="person"><i aria-hidden="true">{initials(name)}</i><Lead title={name} {...rest} /></div>;
export const Product = ({ item, config, sub, tag }) => <div className="person"><Photo item={item} config={config} /><Lead title={item.name} sub={sub} tag={tag} /></div>;
export function Goods({ goods = [], count = 0 }) {
  if (!goods.length) return null; const pictures = goods.filter((g) => g.image).slice(0, 3);
  return <div className="goods">{pictures.length > 0 && <span className="goods-pics">{pictures.map((g, i) => <Photo key={i} item={g} />)}</span>}<span>{goods[0].name}{count > 1 && <small>và {count - 1} món khác</small>}</span></div>;
}
// The goods of an open document: picture, name, how many, amount.
export const Line = ({ item, config, sub, note, children }) => <li><Photo item={item} config={config} /><div><b>{item.name}</b><small>{sub}</small>{note && <small><i>{note}</i></small>}</div><span className="num">{children}</span></li>;
export const Info = ({ rows }) => <dl className="info">{rows.filter(([, v]) => v || v === 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
// One line of a history: what happened, when, how much.
export const Entry = ({ icon, title, sub, value, note, tone = '', noteTone = '' }) => <li><Icon name={icon} /><div>{title}<small>{sub}</small></div><span className="num"><b className={tone}>{value}</b>{note && <small className={noteTone}>{note}</small>}</span></li>;
// What is finished is quiet, only what still needs someone carries colour.
export const State = ({ tone = 'gray', children }) => <span className={'state ' + tone}>{tone === 'green' && <Icon name="check" size={15} />}{children}</span>;
export const Money = ({ value, sub, tone = '', quiet }) => <><span className={(quiet ? 'quiet ' : 'strong ') + tone}>{typeof value === 'number' ? fmtMoney(value) : value}</span>{sub && <small className={tone}>{sub}</small>}</>;
