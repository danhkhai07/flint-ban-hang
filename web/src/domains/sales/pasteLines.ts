// Goods copied from Excel into an order that is being written: code, quantity, price and discount, one row each.
import { useEffect, useRef } from 'react';
import { numberOf, pasted, plain } from '../../kit/cells';
import type { Toast } from '../../kit/ui';
import type { Sellable } from '../../shared/types.gen';

export interface PastedLine { item: Sellable; qty: number; unit_price?: number; discount_pct?: number }
export function linesOf(text: string, goods: Sellable[]) {
  const lines: PastedLine[] = []; const unknown: string[] = []; const by = new Map<string, Sellable>();
  for (const g of goods) for (const k of [g.name, g.barcode, g.code]) if (k) by.set(plain(k), g); // the code wins over a name that looks the same
  for (const cells of pasted(text)) {
    const at = cells.findIndex((c) => by.has(plain(c))); const item = by.get(plain(cells[at])); const numbers = at < 0 ? [] : cells.slice(at + 1).map(numberOf).filter((n) => n !== null);
    if (!item) { if (cells.some((c) => numberOf(c) !== null)) unknown.push(cells.find(Boolean) ?? ''); continue; } // a heading has no numbers
    const [qty = 1, price, pct] = numbers;
    lines.push({ item, qty: qty > 0 ? qty : 1, ...(price !== undefined && price >= 0 && { unit_price: Math.round(price) }), ...(pct !== undefined && pct >= 0 && pct <= 100 && { discount_pct: pct }) });
  }
  return { lines, unknown };
}

export function usePasteLines(on: boolean, goods: Sellable[] | null, toast: Toast, add: (lines: PastedLine[]) => void) {
  const now = useRef({ goods, toast, add }); now.current = { goods, toast, add };
  useEffect(() => {
    if (!on) return undefined;
    const paste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''; const { goods: all, toast: say, add: put } = now.current;
      if (!/[\t\n]/.test(text.trim()) || !all || document.body.classList.contains('modal-open')) return; // a single word goes into the field it is pasted in
      e.preventDefault(); const { lines, unknown } = linesOf(text, all); if (lines.length) put(lines);
      if (!lines.length) say('Không nhận ra mã hàng nào trong phần vừa dán.', 'error'); else say(`Đã dán ${lines.length} mặt hàng${unknown.length ? `, không có mã ${unknown.slice(0, 3).join(', ')}` : ''}.`, unknown.length ? 'error' : undefined);
    };
    window.addEventListener('paste', paste); return () => window.removeEventListener('paste', paste);
  }, [on]);
}
