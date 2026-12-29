// The pictures of the pile: real screenshots of this product, made by tools/layout-pictures.mjs.
import { LAYOUTS, type Layout } from '../../kit/layout';
import type { Pile, PileLook } from '../common/LayoutPile';

const files = import.meta.glob<string>('./bo-cuc/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const picture = (name: string) => files[`./bo-cuc/${name}.webp`] ?? '';
// On a phone the menu is the same in every layout; what differs is the first page and the lists.
const PHONE: Partial<Record<Layout, [name: string, note: string]>> = { side: ['Cơ bản', 'Doanh thu tháng và đơn cần giao'], top: ['Kết quả hôm nay', 'Số của hôm nay đứng đầu'], tiles: ['Ô lớn', 'Mỗi việc một ô có hình'], split: ['Danh sách có ảnh', 'Mỗi đơn một dòng kèm ảnh hàng'], dock: ['Việc cần làm', 'Doanh thu và việc đang chờ'] };
export const PILE: Pile = {
  wide: LAYOUTS.map(({ id, name, note }): PileLook => ({ id, name, note, small: picture(id + '-nho'), large: picture(id) })),
  phone: LAYOUTS.flatMap(({ id }): PileLook[] => { const x = PHONE[id]; return x ? [{ id, name: x[0], note: x[1], small: picture(id + '-dt-nho'), large: picture(id + '-dt') }] : []; }),
  same: { grid: 'side' },
};
