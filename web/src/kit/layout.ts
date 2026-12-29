import { useSyncExternalStore } from 'react';
import type { App } from '../shared/types.gen';

// 'side' keeps the menu on the left, 'top' puts it in a bar above the page with the filters of a list on the left.
// The other four need a product that draws them: 'tiles' opens with one picture per task, 'split' keeps a list beside what is open,
// 'grid' is a dense table with tabs, 'dock' floats the menu at the bottom.
export type Layout = 'side' | 'top' | 'tiles' | 'split' | 'grid' | 'dock';
/** The names people read, and the word for each in the address of the demo (?bo-cuc=). */
export const LAYOUTS: { id: Layout; name: string; note: string; word: string }[] = [
  { id: 'side', name: 'Menu trái', note: 'Dễ làm quen, hợp với mọi cửa hàng', word: 'trai' },
  { id: 'top', name: 'Menu ngang', note: 'Bảng rộng hơn, quen với người dùng web', word: 'ngang' },
  { id: 'tiles', name: 'Ô lớn', note: 'Chữ to, hợp với người ít dùng máy tính', word: 'o-lon' },
  { id: 'split', name: 'Danh sách và chi tiết', note: 'Xem nhiều đơn liên tiếp, không phải mở đóng', word: 'danh-sach' },
  { id: 'grid', name: 'Bảng dày, nhiều tab', note: 'Giống Excel, hợp với kế toán và người nhập liệu', word: 'bang' },
  { id: 'dock', name: 'Thanh nổi', note: 'Thoáng, nhìn nhanh doanh thu và việc cần làm', word: 'thanh-noi' },
];
const BASIC: Layout[] = ['side', 'top'];

let layout: Layout = 'side';
export const layoutNow = () => layout;
export const topMenu = () => layout === 'top';
/** `known`: the layouts this product draws. Any other one that was saved shows as the menu on the left. */
export function setLayout(config: Pick<App, 'layout'>, known: Layout[] = BASIC) {
  layout = known.find((x) => x === config.layout) ?? 'side'; document.documentElement.dataset.layout = layout; document.documentElement.toggleAttribute('data-own', !BASIC.includes(layout));
}

const query = '(min-width: 821px)';
export const isWide = () => window.matchMedia(query).matches;
const watch = (fn: () => void) => { const m = window.matchMedia(query); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn); };
/** Whether this is more than a phone. */
export const useWide = () => useSyncExternalStore(watch, isWide);
/** The table with tabs; phones get the lists of the other layouts. */
export const isDense = () => layout === 'grid' && isWide();
export const isSplit = () => layout === 'split';
