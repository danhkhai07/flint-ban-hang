// What is open beside a list or in a tab, instead of in a sheet over the page. Lists say with useOpen where a row goes when it is opened.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { closeOpen, finish, navigate, showOpen, useParam } from '../shared/router';
import { Icon } from './icons';
import { isDense, isSplit, layoutNow, useWide } from './layout';

/** Whether a detail is drawn in place. */
export const InPane = createContext(false);

/** The tab a page is kept open in, where the layout has tabs. */
export interface TabScope { key: string; title: (text: string) => void; unsaved: (yes: boolean) => void; draft: <T>() => T | null; keep: (value: unknown) => void }
export const Tab = createContext<TabScope | null>(null);
/** False for a page behind another tab: its dialogs stay away until it is back in front. */
export const Front = createContext(true);
export function useTabTitle(text: string) { const tab = useContext(Tab); useEffect(() => { tab?.title(text); }, [text, tab]); }

export interface Opened { id: string | null; open: (id: string) => void; close: () => void; /** Moves on to another row without a step in the history. */ step: (id: string) => void }
export function useOpen(base: string): Opened {
  const named = useParam('open'); const [id, setId] = useState(named); useEffect(() => setId(named), [named]);
  const address = (x: string) => `${base}?open=${x}`;
  if (isSplit()) return { id: named, open: (x) => { if (x !== named) showOpen(address(x), named ? 'replace' : 'push'); }, step: (x) => showOpen(address(x), 'replace'), close: () => closeOpen(base) };
  if (isDense()) return { id: null, open: (x) => navigate(address(x)), step: () => {}, close: () => {} };
  return { id, open: setId, step: setId, close: () => { setId(null); if (named) navigate(base); } };
}
/** A form of what is open takes the place of its sheet; beside a list both stay. */
export const editOver = <T,>(open: Opened, edit: (row: T) => void) => (row: T) => { if (!isSplit()) open.close(); edit(row); };
/** Leaves a form or an open paper for good. */
export function useLeave() { const tab = useContext(Tab); return (to: string) => finish(to, tab?.key); }
/** Keeps what is typed in a form with its tab. `clean` says which value counts as untouched, `take` gives back what was kept. */
export function useKept<T extends object>(value: T | null) {
  const tab = useContext(Tab); const untouched = useRef<T | null>(null);
  useEffect(() => { if (!tab || !value) return; const yes = value !== untouched.current; tab.unsaved(yes); if (yes) tab.keep(value); }, [value, tab]); // also when the layout with tabs is chosen halfway through
  return { take: () => tab?.draft<T>() ?? null, clean: (v: T) => { untouched.current = v; return v; } };
}
/** In the layout with tabs an open paper is a page of its own, without the list. */
export function useAlone() { const id = useParam('open'); return isDense() ? id : null; }
export const Beside = ({ children }: { children: ReactNode }) => <InPane.Provider value={isSplit() || isDense()}>{children}</InPane.Provider>;

let leaving: HTMLElement | null = null;
/** `tab`: a shorter name where the title is long. */
export function PaneSheet({ title, tab = title, tag, sub, footer, onClose, children }: { title: string; tab?: string; tag?: ReactNode; sub?: ReactNode; footer?: ReactNode; onClose: () => void; children?: ReactNode }) {
  useTabTitle(tab); const wide = useWide(); const ref = useRef<HTMLElement>(null); const waits = title === 'Đang tải…';
  useLayoutEffect(() => { // what was open stays in view until the next one is read
    const el = ref.current!; const old = waits ? leaving : null; leaving = null; const at = old?.querySelector<HTMLElement>('.pane-body')?.dataset.at; const done = () => { old?.remove(); el.hidden = false; }; let timer: number | undefined;
    if (old) { el.before(old); el.hidden = true; const body = old.querySelector('.pane-body'); if (body && at) body.scrollTop = Number(at); timer = window.setTimeout(done, 300); }
    return () => { clearTimeout(timer); done(); if (waits) return; const copy = el.cloneNode(true) as HTMLElement; copy.inert = true; copy.setAttribute('aria-hidden', 'true'); copy.querySelector<HTMLElement>('.pane-body')!.dataset.at = String(el.querySelector('.pane-body')?.scrollTop ?? 0); leaving = copy; setTimeout(() => { if (leaving === copy) leaving = null; }, 0); };
  }, [waits]);
  return <section className="pane" aria-label={title} ref={ref}>
    <header className="pane-head">{(!wide || layoutNow() !== 'split') && !isDense() && <button type="button" className="pane-back" onClick={onClose}><Icon name="back" size={18} />Danh sách</button>}<div><div className="pane-name"><h2>{title}</h2>{tag}</div>{sub}</div>{footer && <div className="pane-acts">{footer}</div>}</header>
    <div className="pane-body">{children}</div></section>;
}
