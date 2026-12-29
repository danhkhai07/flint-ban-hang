// The menu of a phone: a floating bar of glass at the bottom with the pages used most, a sheet with all the others, and a round button to add something.
// A product says which pages get a tab and what can be added. Wider screens keep the menu on the left or on top.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import '../../kit/css/dock.css';
import { drawing, Icon } from '../../kit/icons';
import { calm, Thumb } from '../../kit/motion';
import { navigate, navigateSoft, replaceUrl } from '../../shared/router';
import { BASE } from '../../shared/site';
import PageSheet, { plainClick } from './PageSheet';
import type { MenuSection } from './sections';

export interface DockTab { to: string; label: string; icon: string }
/** Something to add: a page to go to, or a form that opens over this one. */
export type DockAction = { label: string; icon: string } & ({ to: string } | { run: () => void });
export interface DockProps { sections: MenuSection[]; loc: string; within: (to: string) => boolean; me: ReactNode; Mark?: ComponentType<{ section: MenuSection }> }

const PHONE = '(max-width: 820px)';

// The back button of the phone closes what is open. An open layer is an entry of its own in the history; a page chosen from it takes that entry's place.
type Layer = '' | 'add' | 'more';
export function useLayer() {
  const [layer, setLayer] = useState<Layer>('');
  useEffect(() => { const back = () => setLayer(''); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const mine = () => (window.history.state as { layer?: boolean } | null)?.layer === true;
  return {
    layer,
    open: (next: Layer) => { window.history.pushState({ layer: true }, ''); setLayer(next); },
    close: () => { setLayer(''); if (mine()) window.history.back(); },
    go: (to: string) => { setLayer(''); if (mine()) { replaceUrl(to); navigateSoft(); window.scrollTo(0, 0); } else navigate(to); },
  };
}

// The keyboard on the screen takes the place of the bar. Browsers do not say that it is open: a text field has the focus, and what is visible gets much lower.
const TYPING = 'textarea, input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="file"], [type="color"], [type="range"], [type="date"], [type="time"])';
export function useKeyboard() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const view = window.visualViewport; const touch = window.matchMedia('(pointer: coarse)'); let full = 0; let width = 0; let seen = false; let timer = 0;
    const look = () => {
      const height = view ? view.height * view.scale : window.innerHeight; if (width !== window.innerWidth) { width = window.innerWidth; full = 0; } full = Math.max(full, height);
      if (!document.activeElement?.matches(TYPING)) { seen = false; setUp(false); return; }
      const low = full - height > 140; seen ||= low; setUp(low || (touch.matches && !seen)); // put away with the field still chosen: the bar comes back
    };
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 60); }; // from one field to the next
    look(); document.addEventListener('focusin', look); document.addEventListener('focusout', soon); view?.addEventListener('resize', look);
    return () => { clearTimeout(timer); document.removeEventListener('focusin', look); document.removeEventListener('focusout', soon); view?.removeEventListener('resize', look); };
  }, []);
  return up;
}

// An icon in its separate strokes, so that each can move by itself. A new `play` draws it again, which starts its movement.
const Lively = ({ name, play }: { name: string; play: number }) => <span key={play} className={'lively i-' + name + (play ? ' play' : '')}><svg className="icon" width={23} height={23} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawing(name).split(/(?=M)/).map((d, i) => <path key={i} d={d} />)}</svg></span>;

export default function PhoneDock({ tabs, actions, icons = {}, sections, loc, within, me, Mark }: DockProps & { tabs: DockTab[]; actions: DockAction[]; icons?: Record<string, string> }) {
  const { layer, open, close, go } = useLayer(); const hidden = useKeyboard(); const [tapped, setTapped] = useState({ name: '', n: 0 });
  const box = useRef<HTMLDivElement>(null); const plus = useRef<HTMLButtonElement>(null); const adding = layer === 'add'; const was = useRef(false);
  const of = (to: string) => sections.find((x) => x.links.some(([path]) => path === to)); const shown = tabs.filter((t) => of(t.to)); const own = new Set(shown.map((t) => t.to));
  const rest = sections.map((x) => ({ ...x, links: x.links.filter(([to]) => !own.has(to)) })).filter((x) => x.links.length);
  const at = layer === 'more' ? undefined : shown.find((t) => within(t.to))?.to; const tap = (name: string) => setTapped((x) => ({ name, n: x.n + 1 })); const play = (name: string) => tapped.name === name ? tapped.n : 0;
  // While the menu of the button is open, nothing else can be reached.
  useLayoutEffect(() => {
    if (!adding) { if (was.current && (document.activeElement === document.body || box.current?.contains(document.activeElement))) plus.current?.focus({ preventScroll: true }); was.current = false; return undefined; }
    was.current = true; const others = [...document.querySelectorAll<HTMLElement>('.app > :not(.dock)'), ...box.current?.querySelectorAll<HTMLElement>('.tabbar') ?? []].filter((x) => !x.inert); others.forEach((x) => { x.inert = true; });
    [...box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []].at(-1)?.focus({ preventScroll: true });
    return () => others.forEach((x) => { x.inert = false; });
  }, [adding]);
  useEffect(() => { if (!layer) return undefined; const wide = window.matchMedia(PHONE); const gone = () => { if (!wide.matches) close(); }; wide.addEventListener('change', gone); return () => wide.removeEventListener('change', gone); }, [layer]);
  function keys(e: KeyboardEvent) {
    if (!adding) return; const all = [...box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [], plus.current!]; const i = all.indexOf(document.activeElement as HTMLElement); const to = (n: number) => { e.preventDefault(); all.at(n % all.length)?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) to(i + 1); else if (e.key === 'ArrowUp' || e.key === 'Tab') to(i - 1);
  }
  const visit = (to: string) => (e: MouseEvent) => {
    if (!plainClick(e)) return; e.preventDefault(); tap(to);
    if (loc === to) window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); else navigate(to); // the page that is open goes back to its top
  };
  return <><div className="dock" ref={box} data-hidden={hidden || undefined} data-adding={adding || undefined} onKeyDown={keys}>
    <div className="dock-dim" onClick={close} />
    <nav className="tabbar" aria-label="Điều hướng nhanh">{shown.map(({ to, label, icon }) => <a key={to} href={BASE + to} aria-current={at === to ? 'page' : undefined} data-on={at === to || undefined} onClick={visit(to)}><Lively name={icon} play={play(to)} />{label}{Mark && <Mark section={of(to)!} />}</a>)}
      <button type="button" aria-haspopup="dialog" aria-expanded={layer === 'more'} data-on={!at || undefined} onClick={() => { tap('more'); open('more'); }}><Lively name="menu" play={play('more')} />Thêm</button><Thumb of="[data-on]" glass /></nav>
    {actions.length > 0 && <div className="dock-add">
      {adding && <div className="dock-menu" role="menu" aria-label="Thêm mới">{actions.map((a, i) => <button key={a.label} type="button" role="menuitem" style={{ animationDelay: 40 + (actions.length - 1 - i) * 30 + 'ms' }} onClick={() => { if ('to' in a) go(a.to); else { close(); a.run(); } }}><i><Icon name={a.icon} size={21} /></i>{a.label}</button>)}</div>}
      <button type="button" className="dock-plus" ref={plus} aria-label={adding ? 'Đóng' : 'Thêm mới'} aria-haspopup="menu" aria-expanded={adding} onClick={() => adding ? close() : open('add')}><Icon name="plus" size={26} /></button></div>}
  </div>
  {layer === 'more' && <PageSheet sections={rest} icons={icons} within={within} foot={me} onClose={close} onPick={(to) => loc === to ? close() : go(to)} />}</>;
}
