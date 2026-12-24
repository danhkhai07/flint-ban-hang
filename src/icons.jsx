import React from 'react';
// 20px stroke icons; category icons are chosen in config.categoryIcons.
const PATHS = {
  next: 'M8 5l5 5-5 5', home: 'M3 9l7-6 7 6v8h-5v-5H8v5H3z', pos: 'M3 4h2l2 9h8l2-6H6.2M8 17h.01M14 17h.01', order: 'M5 3h10v14l-2.5-1.5L10 17l-2.5-1.5L5 17zM8 7h4M8 10.5h4', quote: 'M5 3h7l3 3v11H5zM8 9h4M8 12h4',
  users: 'M7.5 9a3 3 0 100-6 3 3 0 000 6zM2 17c0-3 2.5-5 5.500-5s5.500 2 5.500 5M13.500 3.500a3 3 0 010 5M15 12.300c1.900.7 3 2.500 3 4.700', money: 'M3 5h14v10H3zM10 12.300a2.300 2.300 0 100-4.600 2.300 2.300 0 000 4.600M5.500 7.500v0M14.500 12.500v0',
  box: 'M3 6l7-3 7 3v8l-7 3-7-3zM3 6l7 3 7-3M10 9v8', list: 'M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01', truck: 'M2 5h10v9H2zM12 8h3l3 3v3h-6M5.500 16a1.500 1.500 0 100-3 1.500 1.500 0 000 3M14.500 16a1.500 1.500 0 100-3 1.500 1.500 0 000 3', doc: 'M4 4h12v12H4zM4 8h12M8 8v8',
  gear: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 8a2 2 0 100-4 2 2 0 000 4M7 16a2 2 0 100-4 2 2 0 000 4', bolt: 'M11 2L4 11h5l-1 7 7-9h-5z', drop: 'M10 2.500c3 3.500 5 6 5 8.700a5 5 0 01-10 0c0-2.700 2-5.200 5-8.700z', paint: 'M4 3h11v5H4zM15 5h2v5h-7v2M9 12h2v5H9z',
  menu: 'M3 5.500h14M3 10h14M3 14.500h14', close: 'M5 5l10 10M15 5L5 15', undo: 'M4 8h8a4.500 4.500 0 010 9H8M4 8l3.500-3.500M4 8l3.500 3.500', print: 'M6 7V3h8v4M6 14H3V7h14v7h-3M6 11.500h8V17H6z', tag: 'M3 3h7l7 7-7 7-7-7zM6.500 6.500h.01', note: 'M4 16l1-4 8-8 3 3-8 8zM11 6l3 3', clock: 'M10 17a7 7 0 100-14 7 7 0 000 14zM10 6v4l3 2', keyboard: 'M2 5h16v10H2zM5 8h.01M8 8h.01M11 8h.01M14 8h.01M6 12h8', sliders: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 8a2 2 0 100-4 2 2 0 000 4M7 16a2 2 0 100-4 2 2 0 000 4',
  wrench: 'M16.500 6.500a4 4 0 01-5.300 4.300L6 16a1.700 1.700 0 01-2.400-2.400l5.200-5.200a4 4 0 015-5.200L11.500 5.500l3 3z', search: 'M9 15A6 6 0 109 3a6 6 0 000 12zM13.500 13.500L17 17', back: 'M12 4l-6 6 6 6', plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', trash: 'M4 6h12M8 6V4h4v2M6 6l.7 11h6.600L14 6', check: 'M4 10.500l4 4 8-9', cart: 'M3 4h2l2 9h8l2-6H6.200', person: 'M10 9a3 3 0 100-6 3 3 0 000 6zM4 17c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500',
};
export function Icon({ name, size = 20 }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name] ?? PATHS.box} /></svg>;
}
