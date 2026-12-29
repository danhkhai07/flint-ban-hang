// The tabs of the dense layout as plain data: which pages are open, which one is in front, and what was typed in them and not saved yet.

/** One open page. The key says what it shows, the address may carry more, such as a filter. */
export interface OpenTab { key: string; loc: string; title: string; unsaved?: boolean; /** Only looked at in a layout without tabs: gone once another page is opened. */ passing?: boolean }
export interface TabState { tabs: OpenTab[]; active: string }

const parts = (loc: string) => { const [path = '/', query = ''] = loc.split('?'); return { path: path.replace(/\/$/, '') || '/', query: new URLSearchParams(query) }; };
/** A list is one tab whatever it is filtered by; every paper that is open, being written or being changed has its own. */
export function keyOf(loc: string) {
  const { path, query } = parts(loc); const open = query.get('open'); const copy = query.get('copy');
  return path + (open ? '#' + open : copy ? '#copy-' + copy : '');
}
export const isForm = (key: string) => /\/(moi|sua)(#|$)/.test(key);

/** Goes to an address: the tab that shows it comes to the front, or a new one opens beside the current one. `finished`: the tab of a page that is done with, it closes. */
export function visit(state: TabState, loc: string, finished?: string): TabState {
  const key = keyOf(loc); let { tabs } = state; const at = tabs.findIndex((t) => t.key === state.active);
  if (tabs.some((t) => t.key === key)) tabs = tabs.map((t) => t.key === key && t.loc !== loc ? { ...t, loc } : t);
  else tabs = [...tabs.slice(0, at + 1), { key, loc, title: '' }, ...tabs.slice(at + 1)];
  if (finished !== undefined && finished !== key) tabs = tabs.filter((t, i) => i === 0 || t.key !== finished);
  return tabs === state.tabs && key === state.active ? state : { tabs, active: key };
}
/** The same page without the paper that is open over it. */
const bare = (loc: string) => { const { path, query } = parts(loc); query.delete('open'); return path + (query.size ? '?' + query : ''); };
export const pageKey = (loc: string) => keyOf(bare(loc));
/** A layout without tabs shows one page at a time. What was left open in tabs waits for the layout that has them; a form that is left here is gone, as it always is without tabs. */
export function pass(state: TabState, loc: string, finished?: string): TabState {
  const key = pageKey(loc); if (key === state.active) return state;
  const tabs = state.tabs.filter((t, i) => i === 0 || t.key === key || !(t.key === finished || (t.key === state.active && (t.passing || isForm(t.key)))));
  return { tabs: tabs.some((t) => t.key === key) ? tabs : [...tabs, { key, loc: bare(loc), title: '', passing: true }], active: key };
}
/** Back in the layout with tabs: the page that is on becomes a tab like the others. */
export function settle(state: TabState, loc: string): TabState { return visit({ ...state, tabs: state.tabs.map(({ passing: _, ...t }) => t) }, loc); }
/** Closes a tab; the one to its left comes to the front. The first tab stays. */
export function shut(state: TabState, key: string): TabState {
  const at = state.tabs.findIndex((t) => t.key === key); if (at <= 0) return state;
  const tabs = state.tabs.filter((t) => t.key !== key);
  return { tabs, active: key === state.active ? tabs[at - 1]!.key : state.active };
}
export function change(state: TabState, key: string, part: Partial<OpenTab>): TabState {
  const t = state.tabs.find((x) => x.key === key); if (!t || Object.entries(part).every(([k, v]) => (t[k as keyof OpenTab] ?? false) === (v ?? false))) return state;
  return { ...state, tabs: state.tabs.map((x) => x === t ? { ...x, ...part } : x) };
}

// Kept for this window of the browser and this person: opening the page again brings the tabs back, with what was not saved.
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function shelf(store: Store, person: string) {
  const name = `flint-tabs:${person}`; const draft = (key: string) => `${name}:${key}`;
  const read = <T>(k: string): T | null => { try { return JSON.parse(store.getItem(k) ?? 'null') as T | null; } catch { return null; } };
  const write = (k: string, v: unknown) => { try { store.setItem(k, JSON.stringify(v)); } catch { /* a full or closed store only costs the memory of it */ } };
  return {
    open(home: string): TabState {
      const old = read<TabState>(name); const tabs = Array.isArray(old?.tabs) ? old.tabs.filter((t) => t && typeof t.key === 'string' && typeof t.loc === 'string' && keyOf(t.loc) === t.key) : [];
      const first = { key: keyOf(home), loc: home, title: '' }; const rest = tabs.filter((t) => t.key !== first.key).slice(0, 30);
      return { tabs: [tabs.find((t) => t.key === first.key) ?? first, ...rest], active: rest.some((t) => t.key === old?.active) ? old!.active : first.key };
    },
    save: ({ tabs, active }: TabState) => write(name, { tabs: tabs.filter((t) => !t.passing), active }),
    draft: <T>(key: string) => read<T>(draft(key)),
    keep: (key: string, value: unknown) => write(draft(key), value),
    drop: (key: string) => { try { store.removeItem(draft(key)); } catch { /* nothing kept */ } },
  };
}
