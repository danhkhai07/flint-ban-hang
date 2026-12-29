// The same pages in the groups that suit a layout: the menu on the left keeps its own, the others go by task or as accountants know them.
import { layoutNow } from '../../kit/layout';
import type { MenuSection } from '../common/sections';

import bieudo from './hinh/bieudo.webp'; import don from './hinh/don.webp'; import hang from './hinh/hang.webp'; import khach from './hinh/khach.webp'; import kho from './hinh/kho.webp'; import quay from './hinh/quay.webp'; import vi from './hinh/vi.webp'; import xe from './hinh/xe.webp';

export const PICTURES = { bieudo, don, hang, khach, kho, quay, vi, xe };
export interface Task extends MenuSection { /** One word, where there is little room. */ short: string; picture?: keyof typeof PICTURES }
type Plan = [label: string, short: string, icon: string, picture: keyof typeof PICTURES | undefined, paths: string[]];
const TASKS: Plan[] = [
  ['Tổng quan', 'Tổng quan', 'home', 'bieudo', ['/', '/bao-cao']], ['', 'Đơn', 'order', 'don', ['/don-hang', '/bao-gia', '/tra-hang']], ['', 'Khách', 'users', 'khach', ['/khach-hang']], ['', 'Giao', 'truck', 'xe', ['/giao-hang']],
  ['Thu tiền nợ', 'Thu nợ', 'money', 'vi', ['/cong-no', '/thu-tien', '/chot-ca']], ['', 'Hàng', 'box', 'hang', ['/hang-hoa', '/bang-gia']], ['Kho', 'Kho', 'doc', 'kho', ['/ton-kho', '/nhap-hang', '/xuat-kho', '/chuyen-kho', '/kiem-kho', '/tra-hang-nhap', '/nha-cung-cap', '/kho']],
];
const BOOKS: Plan[] = [
  ['Bán hàng', '', 'order', undefined, ['/don-hang', '/bao-gia', '/giao-hang', '/tra-hang']], ['Mua hàng', '', 'truck', undefined, ['/nhap-hang', '/tra-hang-nhap', '/nha-cung-cap']], ['Kho', '', 'doc', undefined, ['/ton-kho', '/xuat-kho', '/chuyen-kho', '/kiem-kho', '/kho']],
  ['Công nợ', '', 'money', undefined, ['/cong-no', '/thu-tien', '/chot-ca']], ['Danh mục', '', 'box', undefined, ['/hang-hoa', '/khach-hang', '/bang-gia']], ['Báo cáo', '', 'chart', undefined, ['/']],
];
const SETUP: Plan = ['Cấu hình', 'Cấu hình', 'gear', undefined, ['/cau-hinh', '/tai-khoan', '/nhat-ky']];

export function regroup(sections: MenuSection[]): MenuSection[] {
  const layout = layoutNow(); if (layout === 'side' || layout === 'top') return sections;
  const links = new Map(sections.flatMap((x) => x.links).map((l) => [l[0], l])); const planned = layout === 'grid' ? BOOKS : TASKS;
  const home = links.get('/'); if (home && (layout === 'tiles' || layout === 'dock')) links.set('/', ['/', layout === 'tiles' ? 'Màn chính' : home[1], '']); // both open with something for everybody
  if (home && layout === 'tiles') links.set('/bao-cao', ['/bao-cao', 'Báo cáo', home[2]]);
  const make = ([label, short, icon, picture, paths]: Plan): Task => { const own = paths.map((p) => links.get(p)).filter((l) => l !== undefined); return { label: label || (own[0]?.[1] ?? ''), short, icon, picture, links: own }; };
  const known = new Set([...planned, SETUP].flatMap((p) => p[4])); const others = sections.filter((x) => x.links.length > 0 && x.links.every(([to]) => !known.has(to))).map((x): Task => ({ ...x, short: x.icon === 'person' ? 'Của tôi' : x.label }));
  return [...planned.map(make), ...others, make(SETUP)];
}
export const asTasks = (sections: MenuSection[]) => sections as Task[];
