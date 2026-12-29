// A small pile of pictures at the top right of every page, one for each layout. It fans out under the pointer, with the keyboard or with a tap, and a picture is picked.
// It knows nothing of a product: that says which layouts there are, which one is on and what picking does.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { calm } from '../../kit/motion';
import './layout-pile.css';

export interface PileLook { id: string; name: string; note?: string; /** A picture of a few kilobytes for the pile. */ small: string; /** Read only once the pile is opened. */ large: string }
/** The pictures a product has: on a phone only the layouts that differ there, `same` says which of them stands for another one. */
export interface Pile { wide: PileLook[]; phone: PileLook[]; same?: Record<string, string>; /** Whom a pick changes it for in a client's install, when that is not "cả cửa hàng". */ everybody?: string }
/** `about` is one short line on what picking changes. */
interface Props { pile: Pile; now: string; onPick: (id: string) => void; about?: string }

const phone = window.matchMedia('(max-width: 820px)');
const watch = (fn: () => void) => { phone.addEventListener('change', fn); return () => phone.removeEventListener('change', fn); };
export const usePhone = () => useSyncExternalStore(watch, () => phone.matches);

const OPEN_AFTER = 130; const CLOSE_AFTER = 280; const OUT = 'cubic-bezier(.16, 1, .3, 1)';

/** Changes the whole page in one step and fades from the old look to the new one, so nothing blinks. */
export function fadeOver(change: () => void) {
  const page = document as Document & { startViewTransition?: (change: () => void) => unknown }; const typing = document.activeElement;
  const all = () => { flushSync(change); if (typing instanceof HTMLElement && typing !== document.body && typing.isConnected && typing.closest('main')) typing.scrollIntoView({ block: 'nearest' }); else window.scrollTo(0, 0); };
  if (!page.startViewTransition || calm() || document.hidden) all(); else page.startViewTransition(all);
}

export default function LayoutPile({ pile: { wide, phone: narrow, same }, now: saved, onPick, about }: Props) {
  const [open, setOpen] = useState(false); const [leaving, setLeaving] = useState(false); const sheet = usePhone(); const looks = sheet ? narrow : wide; const now = (sheet && same?.[saved]) || saved;
  const root = useRef<HTMLDivElement>(null); const pile = useRef<HTMLButtonElement>(null); const fan = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined); const quiet = useRef(false); // the focus that comes back to the pile must not open it again
  const at = Math.max(0, looks.findIndex((x) => x.id === now)); const top = [0, 1, 2].slice(0, looks.length).map((i) => looks[(at + i) % looks.length]!);
  const later = (fn: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(fn, ms); };
  const show = () => { clearTimeout(timer.current); setLeaving(false); setOpen(true); };
  const focusPile = () => { quiet.current = true; pile.current?.focus({ preventScroll: true }); quiet.current = false; };
  function hide(back = false) {
    clearTimeout(timer.current); if (!open) return; if (back || fan.current?.contains(document.activeElement)) focusPile();
    if (calm()) { setOpen(false); return; } setLeaving(true); later(() => { setOpen(false); setLeaving(false); }, 170);
  }
  function pick(id: string) {
    if (id === now) { hide(); return; }
    const inside = fan.current?.contains(document.activeElement); clearTimeout(timer.current);
    fadeOver(() => { setOpen(false); setLeaving(false); onPick(id); }); if (inside) focusPile();
  }
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-pile', true); return () => { document.documentElement.removeAttribute('data-pile'); clearTimeout(timer.current); }; }, []);
  useEffect(() => { // Escape, a press outside, or the focus going elsewhere
    if (!open) return undefined;
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(fan.current?.contains(document.activeElement)); } };
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) hide(); };
    window.addEventListener('keydown', key, true); document.addEventListener('pointerdown', away); document.addEventListener('focusin', away);
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away); document.removeEventListener('focusin', away); };
  });
  useEffect(() => { if (open && sheet) fan.current?.focus({ preventScroll: true }); }, [open, sheet]);
  useLayoutEffect(() => { // every picture comes out of the pile, one after the other
    const from = pile.current?.getBoundingClientRect(); if (!open || !from || calm()) return;
    fan.current?.querySelectorAll<HTMLElement>('.pile-card').forEach((card, i) => {
      const to = card.getBoundingClientRect(); const x = from.left + from.width / 2 - to.left - to.width / 2; const y = sheet ? 120 : from.top + from.height / 2 - to.top - to.height / 2;
      card.animate([{ transform: sheet ? `translateY(${y}px) rotate(${i % 2 ? 5 : -5}deg)` : `translate(${x}px, ${y}px) rotate(${[-6, 5, -10, 8, -4, 9][i % 6]}deg) scale(.26)`, opacity: 0 }, { opacity: 1, offset: .4 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: i * 24, easing: OUT, fill: 'backwards' });
    });
  }, [open]);

  const cards = () => [...(fan.current?.querySelectorAll<HTMLButtonElement>('.pile-card') ?? [])];
  const enter = () => (cards().find((x) => x.getAttribute('aria-pressed') === 'true') ?? cards()[0])?.focus({ preventScroll: true });
  function keys(e: KeyboardEvent) {
    const list = cards(); const here = list.indexOf(document.activeElement as HTMLButtonElement);
    if (here < 0) { if (e.key === 'ArrowDown') { e.preventDefault(); if (open) enter(); else { flushSync(show); enter(); } } return; }
    const wide = list.filter((x) => x.offsetTop === list[0]!.offsetTop).length; const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide }[e.key]; if (!step) return;
    e.preventDefault(); if (here + step < 0) pile.current?.focus(); else list[Math.min(here + step, list.length - 1)]?.focus();
  }
  const mouse = (e: PointerEvent) => e.pointerType === 'mouse';
  const stay = (e: { preventDefault: () => void }) => e.preventDefault(); // a press here leaves the cursor in the field that is being typed in
  const picked = looks[at];

  return <div className="pile" ref={root} data-open={(open && !leaving) || undefined} data-sheet={(open && sheet) || undefined} onKeyDown={keys}
    onPointerEnter={(e) => { if (!mouse(e) || sheet) return; if (open) show(); else later(show, OPEN_AFTER); }} onPointerLeave={(e) => { if (mouse(e) && !sheet) later(() => hide(), CLOSE_AFTER); }}>
    <button type="button" className="pile-top" ref={pile} aria-haspopup="true" aria-expanded={open} aria-label={`Đổi bố cục, đang dùng ${picked?.name ?? ''}`} onMouseDown={stay}
      onFocus={() => { if (!quiet.current && !sheet && pile.current?.matches(':focus-visible')) show(); }}
      onClick={(e) => { if (!open) { show(); return; } if (e.detail === 0) enter(); else if (window.matchMedia('(hover: none)').matches) hide(); }}>
      {top.map((x, i) => <img key={x.id} src={x.small} alt="" data-place={i} draggable={false} />).reverse()}</button>
    {open && sheet && <div className="pile-dim" data-leaving={leaving || undefined} onClick={() => hide()} />}
    {open && <div className="pile-fan" ref={fan} tabIndex={-1} role={sheet ? 'dialog' : 'group'} aria-modal={sheet || undefined} aria-label="Chọn bố cục" data-leaving={leaving || undefined} onMouseDown={stay} style={{ '--cards': Math.min(looks.length, 3) } as CSSProperties}>
      <header><b>Chọn bố cục</b>{about && <span>{about}</span>}{sheet && <button type="button" onClick={() => hide(true)}>Đóng</button>}</header>
      <div className="pile-cards">{looks.map((x) => <button key={x.id} type="button" className="pile-card" aria-pressed={x.id === picked?.id} onClick={() => pick(x.id)}>
        <span className="pile-picture" style={{ backgroundImage: `url("${x.small}")` }}><img src={x.large} alt="" draggable={false} />{x.id === picked?.id && <i><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>Đang dùng</i>}</span>
        <b>{x.name}</b>{x.note && <small>{x.note}</small>}</button>)}</div></div>}
  </div>;
}
