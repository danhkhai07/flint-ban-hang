import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './styles.css';
import './sales.css';
import { api, useLocation, navigate, setFormats, DOC_TYPES } from './lib.js';
import { Link, Tabs, useToast } from './ui.jsx';
import { Icon } from './icons.jsx';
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
import Items, { Stock } from './kho/Items.jsx';
import { DocumentList, DocumentForm } from './kho/Documents.jsx';
import Suppliers from './kho/Suppliers.jsx';
import Warehouses from './kho/Warehouses.jsx';

// [path, label, icon, other paths that belong to it]
const nav = (config) => {
  const docs = Object.entries(DOC_TYPES).filter(([type]) => config.warehousePages || type === 'issue').map(([, t]) => t.path);
  return [
    { group: '', links: [['/', 'Tổng quan', 'home'], ['/don-hang', config.labels.order, 'order'], ['/tra-hang', config.labels.return, 'undo'], ['/giao-hang', config.labels.shipment, 'truck'], ['/bao-gia', config.labels.quote, 'quote'], ['/khach-hang', config.labels.customer, 'users'], ['/bang-gia', config.labels.priceBook, 'tag'], ['/cong-no', 'Thu tiền, công nợ', 'money', ['/thu-tien']]] },
    { group: config.labels.warehouse, links: [['/ton-kho', 'Tồn kho', 'box'], ['/hang-hoa', config.labels.item, 'list'], [docs[0], 'Phiếu kho', 'doc', docs],
      ...(config.warehousePages ? [['/nha-cung-cap', config.labels.supplier, 'truck']] : [])] },
    { group: '', links: [['/cau-hinh', 'Cấu hình', 'gear', ['/kho']]] },
  ];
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
  for (const [type, t] of Object.entries(DOC_TYPES)) {
    if (path === t.path) return <DocumentList key={type} type={type} {...props} />;
    if (path === t.path + '/moi') return <DocumentForm key={type + 'new'} type={type} {...props} />;
    const m = new RegExp('^' + t.path + '/([\\w-]+)/sua$').exec(path);
    if (m) return <DocumentForm key={m[1]} type={type} id={m[1]} {...props} />;
  }
  return <p className="empty">Không tìm thấy trang. <Link to="/">Về tổng quan</Link></p>;
}

function Login({ config, onDone }) {
  const [error, setError] = useState('');
  return <main className="login"><form className="card" onSubmit={async (e) => {
    e.preventDefault();
    try { await api('/api/login', 'POST', { password: new FormData(e.currentTarget).get('password') }); onDone(); } catch (x) { setError(x.message); }
  }}><img src={config.brand.logo} alt="" height="40" /><h1>{config.brand.name}</h1>
    <label className="field"><span>Mật khẩu</span><input type="password" name="password" required autoFocus /></label>
    {error && <p className="form-error">{error}</p>}<button className="button primary">Đăng nhập</button></form></main>;
}

function App() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  const path = loc.split('?')[0].replace(/\/$/, '') || '/';
  const [toastEl, toast] = useToast();
  const load = () => api('/api/config').then((c) => {
    setFormats(c); setConfig(c);
    document.documentElement.style.setProperty('--accent', c.brand.accent);
    document.title = c.brand.name;
  }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => setMenu(false), [loc]);
  if (error) return <p className="empty">{error}</p>;
  if (!config) return null;
  if (config.auth.enabled && !config.auth.signedIn) return <Login config={config} onDone={load} />;
  if (path === '/pos') return <><Pos config={config} toast={toast} />{toastEl}</>;
  const within = (to) => to === '/' ? path === '/' : path === to || path.startsWith(to + '/');
  const docTabs = Object.entries(DOC_TYPES).filter(([type]) => config.warehousePages || type === 'issue').map(([, t]) => [t.path, t.short]);
  return <div className="app">
    <header className="topbar"><button className="icon-btn" aria-label="Mở menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="list" /></button><b>{config.brand.name}</b>
      <Link to="/pos" className="button primary compact"><Icon name="pos" size={18} />Bán tại quầy</Link></header>
    <nav className={'sidebar' + (menu ? ' open' : '')} aria-label="Điều hướng">
      <Link to="/" className="brand"><img src={config.brand.logo} alt="" /><span>{config.brand.name.replace(/^Flint /, '')}</span></Link>
      <Link to="/pos" className="pos-link"><Icon name="pos" />Bán tại quầy</Link>
      {nav(config).map((g, i) => <div key={i} className="nav-group">{g.group && <p>{g.group}</p>}
        {g.links.map(([to, label, icon, also = []]) => { const on = within(to) || also.some(within); return <Link key={to} to={to} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined}><Icon name={icon} />{label}</Link>; })}
      </div>)}
      {config.demo.enabled && <p className="demo-note">Bản demo. Nạp lại dữ liệu mẫu trong Cấu hình.</p>}
    </nav>
    {menu && <div className="scrim" onClick={() => setMenu(false)} />}
    <main className="content">
      {docTabs.length > 1 && docTabs.some(([to]) => path === to) && <Tabs label="Loại phiếu kho" value={path} onChange={navigate} tabs={docTabs} />}
      {config.warehousePages && ['/cau-hinh', '/kho'].includes(path) && <Tabs label="Cấu hình" value={path} onChange={navigate} tabs={[['/cau-hinh', 'Cấu hình module'], ['/kho', 'Danh sách ' + config.labels.warehouse.toLowerCase()]]} />}
      {route(path, { config, toast })}</main>
    {toastEl}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
