// The dense table of the layout with tabs: rows as high as in Excel, a box above every column, sums below, and editing in the cells that may change.
// Pages say what the columns are; saving always goes through the page, which asks the same API as its forms.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { message } from '../shared/api';
import { fmtMoney, fmtQty } from '../shared/format';
import { passes, pasted, spread, type Pasting } from './cells';
import { DATE_PRESETS } from '../shared/filters';
import { FilterBar, type FilterValues, type SearchOf } from './filters';
import { Icon } from './icons';
import { Drop, type Tab, type Toast } from './ui';

type Value = string | number | null | undefined;
export interface DenseColumn<R> {
  key: string; title: string; width?: number; value: (row: R) => Value;
  /** How a number is written. Without it the column holds text. */
  as?: 'money' | 'qty' | 'pct'; mid?: boolean; sum?: boolean;
  /** Something else than the value alone, such as a picture before it. */
  show?: (row: R) => ReactNode; tone?: (row: R) => string | false;
  /** Left out until someone asks for it. */
  extra?: boolean;
}
/** Something to do with the chosen row. `off` says why it cannot be done now. */
export interface DenseTool<R> { label: string; keys: string; run: (row: R) => void; off?: (row: R) => boolean; danger?: boolean }
export interface DenseOf<R> {
  columns: (DenseColumn<R> | false | null | undefined)[]; tools?: (DenseTool<R> | false)[];
  /** Rows of one paper share a shade. */
  band?: (row: R) => string; about: (row: R) => string;
  may?: (row: R, key: string) => boolean; save?: (cells: Pasting<R>[]) => Promise<void>;
}
interface Props<R, V extends FilterValues, K extends string> extends DenseOf<R> {
  name: string; rows: R[] | null | undefined; error?: string; onOpen?: (row: R) => void; toast?: Toast; unit?: string;
  search?: SearchOf<V> | null; tabs?: { tabs: Tab<K>[]; value: K; onChange: (value: K) => void; label: string };
  /** What is not loaded yet. */
  more?: { text: string; load: () => void } | null; none?: string;
}
const H = 23;
const write = (as: DenseColumn<unknown>['as'], v: Value) => typeof v !== 'number' ? v ?? '' : as === 'money' ? fmtMoney(v) : as === 'pct' ? (v ? fmtQty(v) : '') : fmtQty(v);
const memo = <T,>(fn: () => T): T | null => { try { return fn(); } catch { return null; } };
export const pressed = (e: globalThis.KeyboardEvent) => [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.code.startsWith('Key') ? e.code.slice(3) : e.key === 'Delete' ? 'Del' : e.key].filter(Boolean).join(' ');
export const typing = (e: { target: EventTarget | null }) => e.target instanceof Element && e.target.matches('input:not([type="checkbox"]), textarea, select');
// A column is as wide as what stands in it, so that nothing is cut off. Long text stops at the width the page asks for, or at 240.
let pen: CanvasRenderingContext2D | null | undefined;
function fits<R>(c: DenseColumn<R>, rows: R[], sorted: boolean) {
  pen ??= document.createElement('canvas').getContext('2d'); if (!pen) return c.width ?? 110; const family = getComputedStyle(document.body).fontFamily;
  const size = (text: string, weight: number) => { pen!.font = `${weight} 12.5px ${family}`; return pen!.measureText(text.replace(/\d/g, '0')).width; };
  let wide = size(c.title, 600) + (sorted ? 13 : 0); const room = c.show ? 27 : 0; let most = 0; let longest = '';
  for (const r of rows.slice(0, 400)) { const t = String(write(c.as, c.value(r))); if (t.length >= most - 3) { most = Math.max(most, t.length); const n = size(t, c.tone?.(r) === 'late' ? 600 : 400) + room; if (n > wide) { wide = n; longest = t; } } }
  if (c.sum) wide = Math.max(wide, size(String(write(c.as, rows.reduce((s, r) => s + (Number(c.value(r)) || 0), 0))), 700));
  return Math.ceil(Math.min(wide, longest && !c.as ? Math.max(c.width ?? 0, 240) : Infinity)) + 12;
}
const clockNow = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export function Dense<R extends { id: string | number }, V extends FilterValues = FilterValues, K extends string = string>({ name, columns, rows, error, onOpen, toast, unit = 'dòng', search, tabs, more, none = 'Chưa có gì ở đây', tools = [], band, about, may = () => false, save }: Props<R, V, K>) {
  const all = columns.filter((c): c is DenseColumn<R> => Boolean(c)); const box = useRef<HTMLDivElement>(null); const root = useRef<HTMLElement>(null);
  const [slot, setSlot] = useState<Element | null>(null); useLayoutEffect(() => setSlot(root.current?.closest('.page')?.querySelector('.head-tools') ?? null), []);
  const store = 'flint-cols:' + name; const [picked, setPicked] = useState<Record<string, boolean>>(() => memo(() => JSON.parse(localStorage.getItem(store) ?? '{}') as Record<string, boolean>) ?? {});
  const cols = all.filter((c) => picked[c.key] ?? !c.extra); const pick = (key: string, on: boolean) => { const next = { ...picked, [key]: on }; setPicked(next); memo(() => localStorage.setItem(store, JSON.stringify(next))); };
  const [filter, setFilter] = useState<Record<string, string>>({}); const [sort, setSort] = useState<{ key: string; down: boolean } | null>(null);
  const [at, setAt] = useState<{ id: string | number; key: string } | null>(null); const [edit, setEdit] = useState<{ text: string; whole: boolean } | null>(null); const [saved, setSaved] = useState(''); const [busy, setBusy] = useState(false);
  const wanted = JSON.stringify(filter);
  const list = useMemo(() => {
    let out = rows ?? []; for (const c of all) { const w = filter[c.key]; if (w?.trim()) out = out.filter((r) => { const v = c.value(r); return passes(v, w, String(write(c.as, v))); }); }
    const by = sort && all.find((c) => c.key === sort.key); if (by) out = [...out].sort((a, b) => { const x = by.value(a) ?? ''; const y = by.value(b) ?? ''; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi')) * (sort.down ? -1 : 1); });
    return out;
  }, [rows, wanted, sort?.key, sort?.down]);
  const shades = useMemo(() => { let dark = false; let last = ''; return list.map((r) => { const b = band?.(r); if (b === undefined) return false; if (b !== last) { dark = !dark; last = b; } return !dark; }); }, [list]);

  // Only the rows in sight are drawn. A tab that comes back to the front is scrolled where it was.
  const [view, setView] = useState({ top: 0, height: 800 }); const top = useRef(0);
  useLayoutEffect(() => { const el = box.current; if (!el) return undefined; el.scrollTop = top.current; const size = () => setView({ top: el.scrollTop, height: el.clientHeight }); size(); const watch = new ResizeObserver(size); watch.observe(el); return () => watch.disconnect(); }, []);
  const from = Math.max(0, Math.floor(view.top / H) - 8); const to = Math.min(list.length, Math.ceil((view.top + view.height) / H) + 8);

  const y = at ? list.findIndex((r) => r.id === at.id) : -1; const x = at ? Math.max(0, cols.findIndex((c) => c.key === at.key)) : 0; const row = list[y]; const col = cols[x]; const open = row !== undefined && col !== undefined && save !== undefined && may(row, col.key);
  function go(dy: number, dx: number) {
    const r = list[Math.max(0, Math.min(list.length - 1, (y < 0 ? 0 : y + dy)))]; const c = cols[Math.max(0, Math.min(cols.length - 1, x + dx))]; if (!r || !c) return; setAt({ id: r.id, key: c.key }); setEdit(null);
    const el = box.current; const line = list.indexOf(r) * H; if (el) { const head = 54; const foot = 30; if (line < el.scrollTop) el.scrollTop = line; else if (line + H > el.scrollTop + el.clientHeight - head - foot) el.scrollTop = line + H - el.clientHeight + head + foot; }
    requestAnimationFrame(() => box.current?.querySelector('td.at')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  const start = (text?: string) => { if (open && row && col) setEdit({ text: text ?? String(col.value(row) ?? '').replace('.', ','), whole: text === undefined }); };
  async function store_(cells: Pasting<R>[], refused = 0) {
    if (!save) return; if (!cells.length) { toast?.('Các ô này không sửa được.', 'error'); return; } setBusy(true);
    try { await save(cells); setSaved(clockNow()); if (refused) toast?.(`Đã lưu ${cells.length} ô, bỏ qua ${refused} ô không sửa được.`); } catch (e) { toast?.(message(e), 'error'); } finally { setBusy(false); }
  }
  function commit() { if (!edit || !row || !col) return; const text = edit.text.trim(); setEdit(null); box.current?.focus({ preventScroll: true }); if (text !== String(col.value(row) ?? '').replace('.', ',')) void store_([{ row, key: col.key, text }]); }
  const hands = tools.filter((t): t is DenseTool<R> => t !== false);
  const use = (t: DenseTool<R>) => { if (row && !t.off?.(row)) t.run(row); };
  const keys = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (document.body.classList.contains('modal-open') || edit) return; const k = pressed(e); if (typing(e) && !/^(F\d+|Ctrl P)$/.test(k)) return;
    if (k === 'F2' && open) { e.preventDefault(); start(); return; }
    const t = hands.find((h) => h.keys === k); if (t) { e.preventDefault(); use(t); }
  };
  useEffect(() => { const on = (e: globalThis.KeyboardEvent) => keys.current(e); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);
  function onKey(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return; const page = Math.max(1, Math.floor(view.height / H) - 4);
    const move: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [page, 0], PageUp: [-page, 0], Home: [0, -99], End: [0, 99], Tab: [0, e.shiftKey ? -1 : 1] };
    if (e.key === 'Tab' && (!at || (e.shiftKey ? x === 0 : x === cols.length - 1))) return; // Tab leaves the table at its edge
    const m = move[e.key]; if (m && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); go(...m); return; }
    if (e.key === 'Enter' && row) { e.preventDefault(); if (open) start(); else onOpen?.(row); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && open && e.key !== ' ') { e.preventDefault(); start(e.key); }
  }
  function onPaste(e: ClipboardEvent) {
    if (typing(e) || !save || y < 0) return; e.preventDefault();
    const { cells, refused } = spread(pasted(e.clipboardData.getData('text/plain')), list, cols.map((c) => c.key), { row: y, col: x }, may); void store_(cells, refused);
  }
  function onCopy(e: ClipboardEvent) { if (typing(e) || !row || !col || String(window.getSelection())) return; e.preventDefault(); const v = col.value(row); e.clipboardData.setData('text/plain', typeof v === 'number' ? String(v).replace('.', ',') : v ?? ''); }

  const dates = search?.fields.find((f) => f.type === 'daterange'); const date = dates && search?.values[dates.key]; const preset = typeof date === 'object' ? date?.preset ?? '' : '';
  const [ready, setReady] = useState(document.fonts?.status !== 'loading'); useEffect(() => { void document.fonts?.ready.then(() => setReady(true)); }, []);
  const widths = useMemo(() => new Map(all.map((c) => [c.key, fits(c, rows ?? [], c.key === sort?.key)])), [rows, ready, all.length, sort?.key]); const width = 34 + cols.reduce((s, c) => s + widths.get(c.key)!, 0);
  const loose = cols.some((c) => !c.width); // the columns without a width of their own share what is left of the screen
  return <section className={'dense d-' + name} ref={root}>
    {slot && createPortal(<>
      {hands.length > 0 && <div className="dense-hands">{hands.map((t) => <button key={t.label} type="button" className="button" disabled={!row || t.off?.(row)} onClick={() => use(t)}>{t.label}<kbd>{t.keys.replace(' ', '+')}</kbd></button>)}</div>}
      <div className="dense-look">
        {tabs && <select aria-label={tabs.label} value={tabs.value} onChange={(e) => tabs.onChange(e.target.value as K)}>{tabs.tabs.map(([k, l, n]) => <option key={k} value={k}>{l}{n !== undefined ? ` (${n})` : ''}</option>)}</select>}
        {dates && search && <select aria-label={dates.label} value={preset} onChange={(e) => search.onChange({ ...search.values, [dates.key]: e.target.value ? { preset: e.target.value } : null })}><option value="">Mọi ngày</option>{DATE_PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        {search && <FilterBar {...search} />}
        <Columns all={all} shown={cols} onPick={pick} />
      </div></>, slot)}
    {error && <p className="form-error">{error}</p>}
    <div className="dense-scroll" ref={box} tabIndex={0} role="grid" aria-label={name} aria-rowcount={list.length} aria-busy={busy || !rows} data-wait={!rows && !error ? '' : undefined} onKeyDown={onKey} onPaste={onPaste} onCopy={onCopy} onScroll={(e) => { top.current = e.currentTarget.scrollTop; setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight }); }}>
      <table style={{ minWidth: width }}><colgroup><col style={{ width: 34 }} />{cols.map((c) => <col key={c.key} style={{ width: loose && !c.width ? undefined : widths.get(c.key) }} />)}</colgroup>
        <thead><tr><th className="no">#</th>{cols.map((c) => <th key={c.key} className={c.as ? 'num' : c.mid ? 'mid' : ''} aria-sort={sort?.key === c.key ? sort.down ? 'descending' : 'ascending' : undefined}><button type="button" tabIndex={-1} onClick={() => setSort(sort?.key !== c.key ? { key: c.key, down: false } : sort.down ? null : { key: c.key, down: true })}>{c.title}{sort?.key === c.key && <i>{sort.down ? '↓' : '↑'}</i>}</button></th>)}</tr>
          <tr className="boxes"><th className="no"><Icon name="search" size={12} /></th>{cols.map((c) => <th key={c.key}><input tabIndex={-1} value={filter[c.key] ?? ''} aria-label={'Lọc ' + c.title} title={c.as ? 'Lọc, ví dụ >100000' : 'Lọc'} onChange={(e) => setFilter({ ...filter, [c.key]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setFilter({ ...filter, [c.key]: '' }); if (e.key === 'ArrowDown') { e.preventDefault(); box.current?.focus(); go(0, 0); } }} /></th>)}</tr></thead>
        <tbody>
          {from > 0 && <tr aria-hidden="true" style={{ height: from * H }}><td colSpan={cols.length + 1} /></tr>}
          {list.slice(from, to).map((r, i) => { const n = from + i; const on = n === y; return <tr key={r.id} className={(on ? 'on' : '') + (shades[n] ? ' shade' : '')} aria-selected={on} onDoubleClick={() => { if (!(on && open)) onOpen?.(r); }}>
            <td className="no">{n + 1}</td>
            {cols.map((c, j) => { const here = on && j === x; const v = c.value(r); const tone = c.tone?.(r);
              return <td key={c.key} className={[c.as ? 'num' : c.mid && 'mid', here && 'at', tone].filter(Boolean).join(' ')} onMouseDown={(e) => { if (here && edit) return; if (edit) commit(); e.preventDefault(); box.current?.focus({ preventScroll: true }); setAt({ id: r.id, key: c.key }); }} onDoubleClick={() => { if (here && open) start(); }}>
                {here && edit ? <input className="cell" autoFocus value={edit.text} aria-label={c.title} onFocus={(e) => { if (edit.whole) e.currentTarget.select(); }} onChange={(e) => setEdit({ text: e.target.value, whole: false })} onBlur={commit}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); box.current?.focus({ preventScroll: true }); } else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); commit(); go(e.key === 'Enter' ? 1 : 0, e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0); } }} />
                  : c.show ? c.show(r) : write(c.as, v)}</td>; })}</tr>; })}
          {to < list.length && <tr aria-hidden="true" style={{ height: (list.length - to) * H }}><td colSpan={cols.length + 1} /></tr>}
          {rows && !list.length && <tr className="nothing"><td colSpan={cols.length + 1}>{rows.length ? <>Không có dòng nào khớp ô lọc. <button type="button" className="linkish" onClick={() => setFilter({})}>Bỏ lọc</button></> : none}</td></tr>}
        </tbody>
        <tfoot><tr><td className="no" />{cols.map((c, j) => <td key={c.key} className={c.as ? 'num' : ''}>{c.sum ? write(c.as, list.reduce((s, r) => s + (Number(c.value(r)) || 0), 0)) : j === 0 ? <span className="sum-of">Cộng {list.length.toLocaleString('vi-VN')} {unit}</span> : null}</td>)}</tr></tfoot></table></div>
    <footer className="dense-status">
      <span className="now">{row && col ? <><b>{col.title}</b> · {about(row)}{save && <em>{open ? 'sửa được' : 'chỉ xem'}</em>}</> : 'Chọn một ô để bắt đầu'}</span>
      <span className="hints"><kbd>↑ ↓ ← →</kbd> đi giữa các ô <kbd>Enter</kbd> {open ? 'sửa ô' : 'mở'} {save && <><kbd>F2</kbd> sửa</>}</span>
      <span className="end">{more && <button type="button" className="linkish" onClick={more.load}>{more.text}</button>}{save && <span>Dán được từ Excel</span>}{busy ? <span>Đang lưu…</span> : saved && <span>Đã lưu {saved}</span>}</span></footer>
  </section>;
}

function Columns<R>({ all, shown, onPick }: { all: DenseColumn<R>[]; shown: DenseColumn<R>[]; onPick: (key: string, on: boolean) => void }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return undefined; const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; document.addEventListener('mousedown', away); window.addEventListener('keydown', esc); return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc); }; }, [open]);
  return <div className="dense-cols" ref={ref}><button type="button" className="button" aria-expanded={open} onClick={() => setOpen(!open)}>Chọn cột</button>
    {open && <Drop className="dense-pick" role="dialog" aria-label="Chọn cột">{all.map((c) => { const on = shown.includes(c); return <label key={c.key} className="check"><input type="checkbox" checked={on} disabled={on && shown.length < 3} onChange={(e) => onPick(c.key, e.target.checked)} />{c.title}</label>; })}</Drop>}</div>;
}
