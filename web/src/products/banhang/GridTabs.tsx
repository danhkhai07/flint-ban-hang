// Pages kept open side by side, each behind its own tab. A page in the back keeps what was typed, where it was scrolled to and its own address.
// The layouts without tabs draw their one page here too: changing the layout then moves nothing, and a form that is half filled in stays as it is.
import { Activity, useEffect, useMemo, useRef, useState } from 'react';
import { pressed } from '../../kit/dense';
import { Icon } from '../../kit/icons';
import { Page } from '../../kit/motion';
import { Front, Tab, type TabScope } from '../../kit/pane';
import { change, isForm, pageKey, pass, settle, shelf, shut, visit, type OpenTab, type TabState } from '../../kit/tabs';
import { finishedTab, here, listen, navigateSoft, OwnAddress, replaceUrl } from '../../shared/router';
import type { TabsProps } from '../common/AppShell';
import { useFinder } from './Finder';

const pathOf = (loc: string) => (loc.split('?')[0] ?? '').replace(/\/$/, '') || '/';
const inSight = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((x) => x.offsetParent);

function Kept({ tab, front, alone, scope, page }: { tab: OpenTab; front: boolean; alone: boolean; scope: TabScope | null; page: TabsProps['page'] }) {
  const path = pathOf(tab.loc);
  return <Activity mode={front ? 'visible' : 'hidden'}><Page path={path} still={!alone}><OwnAddress value={alone && front ? null : tab.loc}><Tab value={scope}><Front value={front}>{page(path)}</Front></Tab></OwnAddress></Page></Activity>;
}
export default function GridTabs({ config, sections, page, loc, on }: TabsProps) {
  const kept = useMemo(() => shelf(window.sessionStorage, `${config.brand.name}:${config.user?.id ?? ''}:${config.user?.role ?? ''}`), []); const home = sections.some((x) => x.links.some(([to]) => to === '/')) ? '/' : sections[0]?.links[0]?.[0] ?? '/';
  const [state, setState] = useState<TabState>(() => on ? visit(kept.open(home), here()) : pass({ ...kept.open(home), active: '' }, here())); const now = useRef(state); now.current = state; const [finder, find] = useFinder(sections, false);
  const drawn = useRef(new Set<string>()); drawn.current.add(state.active); // a tab brought back from before is only read when someone looks at it
  const [was, setWas] = useState(on); const isOn = useRef(on); isOn.current = on; const done = useRef<string | undefined>(undefined);
  const move = (next: TabState) => { for (const t of state.tabs) if (!next.tabs.some((x) => x.key === t.key)) drawn.current.delete(t.key); setState(next); };
  if (was !== on) { setWas(on); move(on ? settle(state, here()) : pass(state, here())); }
  else if (!on && pageKey(loc) !== state.active && pathOf(loc) !== '/pos') { // one page at a time: the one that is left goes
    const next = pass(state, loc, done.current); done.current = undefined; if (!isForm(state.active)) drawn.current.delete(state.active); move(next);
  }
  useEffect(() => listen(() => { if (!isOn.current) { done.current = finishedTab(); return; } const at = here(); if (pathOf(at) === '/pos') return; const over = finishedTab(); if (over) { kept.drop(over); drawn.current.delete(over); } setState((s) => visit(s, at, over)); }), []);
  const before = useRef(state.tabs); useEffect(() => { for (const t of before.current) if (!state.tabs.some((x) => x.key === t.key)) { kept.drop(t.key); scopes.current.delete(t.key); } before.current = state.tabs; kept.save(state); }, [state]);
  useEffect(() => { document.querySelector('.tab-row [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [state.active, on]);
  const scopes = useRef(new Map<string, TabScope>()); // the same object for the life of a tab
  const scopeOf = (key: string) => { let s = scopes.current.get(key); if (!s) { s = { key, title: (title) => setState((x) => change(x, key, { title })), unsaved: (unsaved) => { if (!unsaved) kept.drop(key); setState((x) => change(x, key, { unsaved })); }, draft: () => kept.draft(key), keep: (v) => kept.keep(key, v) }; scopes.current.set(key, s); } return s; };
  const go = (loc: string) => { replaceUrl(loc); navigateSoft(); };
  function close(key: string) {
    const { current: s } = now; const tab = s.tabs.find((t) => t.key === key); if (!tab || tab === s.tabs[0] || (tab.unsaved && !window.confirm(`Đóng "${tab.title}"? Phần chưa lưu sẽ mất.`))) return;
    const next = shut(s, key); kept.drop(key); drawn.current.delete(key); scopes.current.delete(key); setState(next); const to = next.tabs.find((t) => t.key === next.active); if (next.active !== s.active && to) go(to.loc);
  }
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (!isOn.current || document.body.classList.contains('modal-open')) return; const k = pressed(e); const { current: s } = now; const n = /^Digit([1-9])$/.exec(e.code);
      if (e.altKey && !e.ctrlKey && n) { e.preventDefault(); const t = s.tabs[Number(n[1]) - 1]; if (t) go(t.loc); } else if (k === 'Alt W') { e.preventDefault(); close(s.active); } else if (k === 'F8') { e.preventDefault(); inSight('.page-actions .primary')?.click(); } else if (k === 'Alt X') { e.preventDefault(); inSight('[data-key="Alt X"]')?.click(); }
    };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, []);
  return <>{on && <div className="tab-row" role="tablist" aria-label="Các tab đang mở">{state.tabs.map((t, i) => { const front = t.key === state.active; return <div key={t.key} className={front ? 'on' : ''} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close(t.key); } }}>
      <button type="button" role="tab" aria-selected={front} title={i < 9 ? `Alt+${i + 1}` : undefined} onClick={() => go(t.loc)}>{i === 0 && <Icon name="home" size={15} />}{(i > 0 || t.title) && <span>{t.title || 'Đang mở'}</span>}{t.unsaved && <i title="Chưa lưu" aria-label="chưa lưu" />}</button>
      {i > 0 && <button type="button" className="tab-close" aria-label={'Đóng ' + t.title} title="Đóng (Alt+W)" onClick={() => close(t.key)}><Icon name="close" size={12} /></button>}</div>; })}
      <button type="button" className="tab-plus" aria-label="Mở thêm tab" title="Mở thêm tab" onClick={find}><Icon name="plus" size={16} /></button></div>}
    <div className={on ? 'tab-pages' : 'one-page'}>{state.tabs.filter((t) => drawn.current.has(t.key)).map((t) => <Kept key={t.key} tab={t} front={t.key === state.active} alone={!on} scope={t.passing ? null : scopeOf(t.key)} page={page} />)}</div>{finder}</>;
}
