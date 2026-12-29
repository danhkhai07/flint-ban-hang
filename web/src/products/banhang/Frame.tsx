// What stands around a page on a computer in the four layouts of this product: a bar with a way back, a rail, a row of menus, or a floating dock.
import { Icon } from '../../kit/icons';
import { layoutNow } from '../../kit/layout';
import { Link } from '../../shared/router';
import { can } from '../../shared/session';
import { asset } from '../../shared/site';
import type { App } from '../../shared/types.gen';
import type { FrameProps } from '../common/AppShell';
import { Entry, useOpenMenu } from '../common/TopMenu';
import { useLate } from './counts';
import { FindButton, useFinder } from './Finder';
import { asTasks, PICTURES, type Task } from './sections';

export const nameOf = (config: App) => config.brand.name.replace(/^Flint /, '');
const Brand = ({ config, className }: { config: App; className: string }) => <Link to="/" className={className} aria-label={config.brand.name}>{config.brand.logo && <img src={asset(config.brand.logo)} alt="" />}<b>{nameOf(config)}</b></Link>;
const setupOf = (sections: Task[]) => sections.find((x) => x.icon === 'gear'); const first = (x: Task) => x.links[0]?.[0] ?? '/';
/** Red counts, for late work alone. */
const lateOf = (x: Task, late: number, overdue: number) => x.picture === 'xe' ? late : x.picture === 'vi' ? overdue : 0;
const Badge = ({ n }: { n: number }) => n > 0 && <em className="late-badge" aria-label={`${n} việc trễ`}>{n > 99 ? '99+' : n}</em>;

function Tiles({ config, sections, section, path, me }: FrameProps) {
  const [finder, find] = useFinder(sections); const tasks = asTasks(sections); const setup = setupOf(tasks); const others = tasks.filter((x) => !x.picture && x !== setup);
  return <header className="big-top">{path === '/' ? <Brand config={config} className="big-brand" /> : <Link to="/" className="big-back"><Icon name="back" size={26} />Màn chính</Link>}
    <FindButton onClick={find}>Tìm hàng, khách hoặc đơn</FindButton>{path !== '/' && can('sell') && <Link to="/pos" className="big-sell"><Icon name="pos" size={24} />Bán tại quầy</Link>}
    {others.map((x) => <Link key={x.label} to={first(x)} className="big-square" aria-label={x.label} title={x.label} aria-current={x === section ? 'page' : undefined}><Icon name={x.icon} size={26} /></Link>)}
    {setup && <Link to={first(setup)} className="big-square" aria-label="Cấu hình" title="Cấu hình" aria-current={setup === section ? 'page' : undefined}><Icon name="gear" size={26} /></Link>}<div className="frame-me">{me}</div>{finder}</header>;
}

function Rail({ config, sections, section, loc, me }: FrameProps) {
  const [finder, find] = useFinder(sections); const tasks = asTasks(sections); const setup = setupOf(tasks); const { late, overdue } = useLate(loc);
  const entry = (x: Task) => <Link key={x.label} to={first(x)} aria-current={x === section ? 'page' : undefined} title={x.label}><Icon name={x.icon} size={22} />{x.short}<Badge n={lateOf(x, late, overdue)} /></Link>;
  return <nav className="rail" aria-label="Điều hướng"><Link to="/" className="rail-mark" aria-label={config.brand.name}>{nameOf(config).charAt(0)}</Link>{tasks.filter((x) => x !== setup).map(entry)}
    <button type="button" onClick={find} title="Tìm nhanh (Ctrl K)"><Icon name="search" size={22} />Tìm</button>
    <div className="rail-end">{can('sell') && <Link to="/pos" className="rail-sell"><Icon name="pos" size={22} />Quầy</Link>}{setup && entry(setup)}<div className="frame-me">{me}</div></div>{finder}</nav>;
}

function Books({ config, sections, section, within, me }: FrameProps) {
  const [finder, find] = useFinder(sections); const { open, setOpen, box } = useOpenMenu();
  return <header className="books" ref={box}><Brand config={config} className="books-brand" /><nav aria-label="Menu chính"><ul>{sections.map((x) => <Entry key={x.label} section={x} on={x === section} {...{ within, open, setOpen }} />)}</ul></nav>
    {can('sell') && <Link to="/pos" className="button books-sell">Bán tại quầy</Link>}<FindButton onClick={find}>Tìm mọi thứ</FindButton><div className="frame-me">{me}</div>{finder}</header>;
}

function Dock({ config, sections, section, loc, me }: FrameProps) {
  const [finder, find] = useFinder(sections); const tasks = asTasks(sections); const { late, overdue } = useLate(loc); const by = (p: string) => tasks.find((x) => x.picture === p); const setup = setupOf(tasks);
  const icon = (x: Task) => <li key={x.label}><Link to={first(x)} aria-current={x === section ? 'page' : undefined} aria-label={x.label}><span>{x.picture ? <img src={PICTURES[x.picture]} alt="" /> : <Icon name={x.icon} size={30} />}</span><Badge n={lateOf(x, late, overdue)} /><b aria-hidden="true">{x.label}</b></Link></li>;
  const row = (...names: string[]) => names.map(by).filter((x) => x !== undefined).map(icon);
  return <><header className="glass-top"><Brand config={config} className="glass-brand" /><FindButton onClick={find}>Tìm hoặc gõ lệnh</FindButton><div className="frame-me">{me}</div></header>
    <nav className="float-dock" aria-label="Điều hướng"><ul>{row('bieudo', 'don', 'khach')}{can('sell') && <li><Link to="/pos" aria-label="Bán tại quầy"><span><img src={PICTURES.quay} alt="" /></span><b aria-hidden="true">Bán tại quầy</b></Link></li>}{row('xe', 'vi', 'hang', 'kho')}
      <li className="dock-line" aria-hidden="true" />{tasks.filter((x) => !x.picture && x !== setup).map(icon)}{setup && icon(setup)}</ul></nav>{finder}</>;
}
const FRAMES = { tiles: Tiles, split: Rail, grid: Books, dock: Dock };
export default function Frame(props: FrameProps) { const layout = layoutNow(); if (layout === 'side' || layout === 'top') return null; const Own = FRAMES[layout]; return <Own {...props} />; }
