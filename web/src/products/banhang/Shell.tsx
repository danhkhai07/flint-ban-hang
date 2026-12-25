import AppShell, { when, type Product } from '../common/AppShell';
import type { MenuSection } from '../common/sections';
import { paperLinks, shopRoute } from '../common/routes';
import Settings from '../common/Settings';
import Customers from '../../domains/sales/Customers';
import Overview from '../../domains/sales/Overview';
import { Icon } from '../../kit/icons';
import { Link } from '../../shared/router';
import { can } from '../../shared/session';
import type { App } from '../../shared/types.gen';

const sections = (config: App): MenuSection[] => {
  const l = config.labels; const docs = paperLinks(config); const papers = 'sell|money|stock|reports';
  return [
    { label: 'Tổng quan', icon: 'home', links: [['/', 'Tổng quan', 'reports']] },
    { label: l.order, icon: 'order', links: [['/don-hang', l.order, papers], ['/bao-gia', l.quote, 'sell|reports'], ['/giao-hang', l.shipment, papers], ['/tra-hang', l.return, papers]] },
    { label: l.customer, icon: 'users', links: [['/khach-hang', l.customer, 'sell|money|reports'], ['/cong-no', 'Công nợ', 'sell|money|reports'], ['/thu-tien', 'Thu chi', 'sell|money|reports'], ...when(config.shifts !== 'off', '/chot-ca', 'Chốt ca', 'reports')] },
    { label: l.item, icon: 'box', links: [['/hang-hoa', l.item, 'sell|stock|prices|reports'], ['/ton-kho', 'Tồn kho', 'sell|stock|prices|reports'], ['/bang-gia', l.priceBook, 'prices']] },
    { label: l.warehouse, icon: 'doc', links: [...docs, ...when(config.warehousePages, '/nha-cung-cap', l.supplier, 'stock')] },
    { label: 'Cấu hình', icon: 'gear', links: [['/cau-hinh', 'Cấu hình', 'settings'], ['/tai-khoan', 'Tài khoản', 'users'], ['/nhat-ky', 'Nhật ký', 'settings'], ...when(config.warehousePages, '/kho', 'Danh sách ' + l.warehouse.toLowerCase(), 'stock')] },
  ];
};

const banHang: Product = {
  sections, till: () => true, order: ['home', 'box', 'order', 'users', 'doc'], visitors: () => ['owner', 'manager', 'cashier', 'stock'],
  route: (path, props) => path === '/' ? <Overview {...props} /> : path === '/khach-hang' ? <Customers {...props} /> : path === '/cau-hinh' ? <Settings {...props} /> : shopRoute(path, props),
  Primary: ({ className, on }) => can('sell') && <Link to="/pos" className={className}><Icon name="pos" size={on === 'side' ? 20 : 18} />{on === 'bar' ? 'Bán hàng' : 'Bán tại quầy'}</Link>,
};
export default function Shell({ first }: { first: App }) { return <AppShell first={first} product={banHang} />; }
