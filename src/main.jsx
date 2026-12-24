import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './styles.css';
import './sales.css';
import './pos.css';
import './list.css';
import './forms.css';
import './top.css';
import './motion.css';
import { api, asset, can, demoRole, hooks, setDemoRole, setMe, useLocation, replaceUrl, navigateSoft, setFormats, topMenu, DOC_TYPES } from './lib.js';
import { Link, Menu, Section, useToast } from './ui.jsx';
import { Icon } from './icons.jsx';
import { Page } from './motion.jsx';
import Safe from './Safe.jsx';
import Pos from './pages/Pos.jsx';
import Overview from './pages/Overview.jsx';
import { SalesList, SalesForm } from './pages/Sales.jsx';
import Receipts from './pages/Receipts.jsx';
import Returns from './pages/Returns.jsx';
import Shipments from './pages/Shipments.jsx';
import PriceBooks from './pages/PriceBooks.jsx';
import Customers from './pages/Customers.jsx';
import Debts from './pages/Debts.jsx';
import Settings from './pages/Settings.jsx';
import Users from './pages/Users.jsx';
import Audit from './pages/Audit.jsx';
import Shifts from './pages/Shifts.jsx';
import TopMenu from './TopMenu.jsx';
import { Gatekeeper, Login, PasswordForm, Setup } from './pages/Access.jsx';
import Items, { Stock } from './kho/Items.jsx';
import { DocumentList, DocumentForm } from './kho/Documents.jsx';
import Suppliers from './kho/Suppliers.jsx';
import Warehouses from './kho/Warehouses.jsx';

// The menu has one entry per section; the pages of a section are reached from its heading.
// Links carry the permission they need, sections without any open page disappear.
const sections = (config) => {
  const l = config.labels; const docs = Object.entries(DOC_TYPES).filter(([type]) => config.warehousePages || type === 'issue').map(([, t]) => [t.path, t.short, 'stock']); const papers = 'sell|money|stock|reports';
  return [
    { label: 'Tổng quan', icon: 'home', links: [['/', 'Tổng quan', 'reports']] },
    { label: l.order, icon: 'order', links: [['/don-hang', l.order, papers], ['/bao-gia', l.quote, 'sell|reports'], ['/giao-hang', l.shipment, papers], ['/tra-hang', l.return, papers]] },
    { label: l.customer, icon: 'users', links: [['/khach-hang', l.customer, 'sell|money|reports'], ['/cong-no', 'Công nợ', 'sell|money|reports'], ['/thu-tien', 'Thu chi', 'sell|money|reports'], ...(config.shifts === 'off' ? [] : [['/chot-ca', 'Chốt ca', 'reports']])] },
    { label: l.item, icon: 'box', links: [['/hang-hoa', l.item, 'sell|stock|prices|reports'], ['/ton-kho', 'Tồn kho', 'sell|stock|prices|reports'], ['/bang-gia', l.priceBook, 'prices']] },
    { label: l.warehouse, icon: 'doc', links: [...docs, ...(config.warehousePages ? [['/nha-cung-cap', l.supplier, 'stock']] : [])] },
    { label: 'Cấu hình', icon: 'gear', links: [['/cau-hinh', 'Cấu hình', 'settings'], ['/tai-khoan', 'Tài khoản', 'users'], ['/nhat-ky', 'Nhật ký', 'settings'], ...(config.warehousePages ? [['/kho', 'Danh sách ' + l.warehouse.toLowerCase(), 'stock']] : [])] },
  ].map((x) => ({ ...x, links: x.links.filter(([, , need]) => can(need)) })).filter((x) => x.links.length);
};

function route(path, props) {
  if (path === '/') return <Overview {...props} />;
  for (const [kind, base] of [['order', '/don-hang'], ['quote', '/bao-gia']]) {
    if (path === base) return <SalesList key={kind} kind={kind} {...props} />;
    if (path === base + '/moi') return <SalesForm key={kind + 'new'} kind={kind} {...props} />;
    const m = new RegExp('^' + base + '/([\\w-]+)/sua$').exec(path);
    if (m) return <SalesForm key={m[1]} kind={kind} id={m[1]} {...props} />;
  }
  if (path === '/tra-hang') return <Returns {...props} />;
  if (path === '/giao-hang') return <Shipments {...props} />;
  if (path === '/bang-gia') return <PriceBooks {...props} />;
  if (path === '/thu-tien') return <Receipts {...props} />;
  if (path === '/khach-hang') return <Customers {...props} />;
  if (path === '/cong-no') return <Debts {...props} />;
  if (path === '/ton-kho') return <Stock {...props} />;
  if (path === '/hang-hoa') return <Items {...props} />;
  if (path === '/nha-cung-cap') return <Suppliers {...props} />;
  if (path === '/kho') return <Warehouses {...props} />;
  if (path === '/cau-hinh') return <Settings {...props} />;
  if (path === '/tai-khoan') return <Users {...props} />;
  if (path === '/nhat-ky') return <Audit {...props} />;
  if (path === '/chot-ca') return <Shifts {...props} />;
  for (const [type, t] of Object.entries(DOC_TYPES)) {
    if (path === t.path) return <DocumentList key={type} type={type} {...props} />;
    if (path === t.path + '/moi') return <DocumentForm key={type + 'new'} type={type} {...props} />;
    const m = new RegExp('^' + t.path + '/([\\w-]+)/sua$').exec(path);
    if (m) return <DocumentForm key={m[1]} type={type} id={m[1]} {...props} />;
  }
  return <p className="empty">Không tìm thấy trang. <Link to="/">Về tổng quan</Link></p>;
}

const Go = ({ to }) => { useEffect(() => { replaceUrl(to); navigateSoft(); }, []); return null; };

function App() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false); const [password, setPassword] = useState(false);
  const loc = useLocation();
  const path = loc.split('?')[0].replace(/\/$/, '') || '/';
  const [toastEl, toast] = useToast();
  const load = () => api('/api/config').then((c) => {
    setFormats(c); setMe(c.user); setConfig(c);
    document.documentElement.style.setProperty('--accent', c.brand.accent);
    document.title = c.brand.name;
  }).catch((e) => setError(e.message));
  useEffect(() => { hooks.signedOut = load; load(); }, []);
  useEffect(() => setMenu(false), [loc]);
  if (error) return <p className="empty">{error}</p>;
  if (!config) return <p className="empty">Đang mở…</p>;
  if (!config.auth.signedIn) return config.auth.mode === 'host' ? <p className="empty">Đăng nhập ở trang chính rồi mở lại trang này.</p> : config.auth.setup ? <Setup config={config} onDone={load} /> : <Login config={config} onDone={load} />;
  if (path === '/pos' && can('sell')) return <><Pos config={config} toast={toast} />{toastEl}<Gatekeeper config={config} /></>;
  const within = (to) => to === '/' ? path === '/' : path === to || path.startsWith(to + '/');
  const menuItems = sections(config); const section = menuItems.find((x) => x.links.some(([to]) => within(to)));
  const first = menuItems[0]?.links[0][0]; if (!section && first && (path === '/' || path === '/pos')) return <Go to={first} />;
  const me = config.auth.mode === 'demo' ? <label><span>Bản demo, xem với vai trò</span><select value={demoRole()} onChange={(e) => setDemoRole(e.target.value)}>{config.roles.filter((r) => ['owner', 'manager', 'cashier', 'stock'].includes(r.id)).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
        : config.auth.mode === 'own' ? <><div><b>{config.user.name}</b><small>{config.roles.find((r) => r.id === config.user.role)?.label}</small></div><Menu label="⋯" items={[{ label: 'Đổi mật khẩu', onClick: () => setPassword(true) }, { label: 'Đăng xuất', onClick: async () => { await api('/api/logout', 'POST', {}); load(); } }]} /></> : <b>{config.user.name}</b>;
  return <div className="app">
    {topMenu() && <TopMenu config={config} sections={menuItems} current={section} within={within} me={me} />}
    <header className="topbar"><button className="icon-btn" aria-label="Mở menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button><b>{config.brand.name}</b>
      {can('sell') && <Link to="/pos" className="button primary compact"><Icon name="pos" size={18} />Bán tại quầy</Link>}</header>
    <nav className={'sidebar' + (menu ? ' open' : '')} aria-label="Điều hướng">
      <Link to="/" className="brand" aria-label={config.brand.name}>{config.brand.logo && <img src={asset(config.brand.logo)} alt="" />}<span>{config.brand.name.replace(/^Flint /, '')}</span></Link>
      {can('sell') && <Link to="/pos" className="pos-link"><Icon name="pos" />Bán tại quầy</Link>}
      {menuItems.map((x) => <React.Fragment key={x.label}><Link to={x.links[0][0]} className={x === section ? 'active' : ''}><Icon name={x.icon} />{x.label}</Link>
        {x === section && x.links.length > 1 && <div className="subnav">{x.links.map(([to, label]) => <Link key={to} to={to} className={within(to) ? 'here' : ''} aria-current={within(to) ? 'page' : undefined}>{label}</Link>)}</div>}</React.Fragment>)}
      <div className="me">{me}</div>
    </nav>
    {menu && <div className="scrim" onClick={() => setMenu(false)} />}
    <main className="content"><Page key={path} path={path}>
      <Section.Provider value={section && { ...section, path }}>{section || !first ? route(path, { config, toast, reloadConfig: load }) : <p className="empty">Bạn không có quyền xem trang này.</p>}</Section.Provider></Page></main>
    {toastEl}{password && <PasswordForm toast={toast} onClose={() => setPassword(false)} />}<Gatekeeper config={config} />
  </div>;
}

createRoot(document.getElementById('root')).render(<Safe><App /></Safe>);
