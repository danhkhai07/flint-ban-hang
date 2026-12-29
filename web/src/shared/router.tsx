import { createContext, useContext, useLayoutEffect, useSyncExternalStore, type AnchorHTMLAttributes } from 'react';
import { BASE } from './site';

const listeners = new Set<() => void>();
export const here = () => (window.location.pathname.slice(BASE.length) || '/') + window.location.search;
/** Changes the address without a new page in the history; navigateSoft then shows what it names. */
export const replaceUrl = (to: string) => window.history.replaceState({}, '', BASE + to);
export const navigateSoft = () => listeners.forEach((fn) => fn());
export function navigate(to: string) {
  window.history.pushState({}, '', BASE + to);
  navigateSoft();
  window.scrollTo(0, 0);
}
let finished: string | undefined;
/** Goes on after a form was saved or left: where pages are kept open in tabs, the tab of the form closes. */
export function finish(to: string, tab: string | undefined) { finished = tab; navigate(to); finished = undefined; }
export const finishedTab = () => finished;
/** Names what is open in the address and leaves the page where it is scrolled to. */
export function showOpen(to: string, how: 'push' | 'replace') {
  if (how === 'push') window.history.pushState({ over: true }, '', BASE + to); else window.history.replaceState(window.history.state, '', BASE + to);
  navigateSoft();
}
/** Back to the list below: one step in the history when it was opened from there. */
export function closeOpen(to: string) {
  if ((window.history.state as { over?: boolean } | null)?.over) window.history.back(); else showOpen(to, 'replace');
}
/** Tells about every new address, before anything is drawn. */
export function listen(update: () => void) {
  listeners.add(update); window.addEventListener('popstate', update);
  return () => { listeners.delete(update); window.removeEventListener('popstate', update); };
}
/** The address inside the app, also when it changed before the page was listening. */
export const useLocation = () => { const now = useSyncExternalStore(listen, here); return useContext(OwnAddress) ?? now; };
/** A page kept open in a tab goes on reading its own address while another tab is in front. */
export const OwnAddress = createContext<string | null>(null);
export const useParam = (name: string) => new URLSearchParams(useLocation().split('?')[1]).get(name);
/** Shows another address when it is drawn. */
export function Redirect({ to }: { to: string }) { useLayoutEffect(() => { replaceUrl(to); navigateSoft(); }, []); return null; }

export function Link({ to, children, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={BASE + to} {...rest} onClick={(e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); navigate(to);
  }}>{children}</a>;
}
