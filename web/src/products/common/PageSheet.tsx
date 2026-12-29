// The sheet behind "Thêm" on a phone: every page without a tab, as a grid that rises from the bottom. Stands on its own, for any product with a bar of tabs.
import type { MouseEvent, ReactNode } from 'react';
import '../../kit/css/page-sheet.css';
import { Icon } from '../../kit/icons';
import { Modal } from '../../kit/ui';
import { BASE } from '../../shared/site';
import type { MenuSection } from './sections';

/** A click that stays in this tab of the browser. */
export const plainClick = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0);
interface Props {
  /** The sections with the pages to show; a section with several pages gets a heading. */
  sections: MenuSection[];
  /** An icon for a page that should not have the one of its section. */
  icons?: Record<string, string>;
  within: (to: string) => boolean; onPick: (to: string) => void; onClose: () => void;
  /** Under the pages: who is signed in. */
  foot?: ReactNode;
}
export default function PageSheet({ sections, icons = {}, within, onPick, onClose, foot }: Props) {
  const tile = ([to, label]: MenuSection['links'][number], x: MenuSection) => <li key={to}><a href={BASE + to} aria-current={within(to) ? 'page' : undefined} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); onPick(to); } }}><i><Icon name={icons[to] ?? x.icon} size={22} /></i>{label}</a></li>;
  const single = sections.filter((x) => x.links.length === 1); const groups = sections.filter((x) => x.links.length > 1);
  return <Modal title="Thêm" className="page-sheet" onClose={onClose}>
    {single.length > 0 && <ul className="page-tiles">{single.map((x) => tile(x.links[0]!, x))}</ul>}
    {groups.map((x) => <section key={x.label}><h3>{x.label}</h3><ul className="page-tiles">{x.links.map((link) => tile(link, x))}</ul></section>)}
    {foot && <div className="page-sheet-foot">{foot}</div>}</Modal>;
}
