// The sums behind the dense table: what a filter lets through, what a paste from Excel means. No pictures here, so that they can be tested alone.

/** Text without marks and capitals, for looking things up. */
export const plain = (v: unknown) => String(v ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

/** A number as people type it here or copy it from Excel: "1.250.000", "1,250,000", "2,5", "12.5", "8%". Null when it is none. */
export function numberOf(text: string): number | null {
  let s = text.replace(/[\s₫%]/g, '').replace(/đ$/i, ''); if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const dots = s.split('.').length - 1; const commas = s.split(',').length - 1;
  if (dots && commas) { const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.'; s = s.replaceAll(decimal === ',' ? '.' : ',', '').replace(decimal, '.'); } // the last mark is the decimal one
  else if (commas) s = commas > 1 || /^-?[1-9]\d{0,2},\d{3}$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.');
  else if (dots) s = dots > 1 || /^-?[1-9]\d{0,2}\.\d{3}$/.test(s) ? s.replaceAll('.', '') : s;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}

/** Whether a value passes the box above its column: part of a text, or for numbers also >100000, <5, >=, <=, =. */
export function passes(value: unknown, wanted: string, shown = String(value ?? '')) {
  const w = wanted.trim(); if (!w) return true;
  const m = /^(>=|<=|>|<|=)\s*(.+)$/.exec(w);
  if (m && typeof value === 'number') { const n = numberOf(m[2]!); if (n === null) return true; return { '>': value > n, '<': value < n, '>=': value >= n, '<=': value <= n, '=': value === n }[m[1]!]!; }
  if (typeof value === 'number') { const digits = w.replace(/[^\d]/g, ''); return plain(shown).includes(plain(w)) || (digits !== '' && String(value).startsWith(digits)); }
  return plain(shown).includes(plain(w));
}

/** What the clipboard holds after copying cells in Excel: rows of cells. A cell with a line break or a tab comes in quotes. */
export function pasted(text: string): string[][] {
  const rows: string[][] = [[]]; let cell = ''; let quoted = false; const s = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]!;
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; }
    else if (c === '"' && cell === '') quoted = true;
    else if (c === '\t' || c === '\n') { rows.at(-1)!.push(cell.trim()); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell.trim()); return rows;
}

export interface Pasting<R> { row: R; key: string; text: string }
/** Lays pasted cells over the table from one cell on. Cells that may not be changed are counted, never touched. */
export function spread<R>(cells: string[][], rows: R[], keys: string[], at: { row: number; col: number }, may: (row: R, key: string) => boolean) {
  const out: Pasting<R>[] = []; let refused = 0;
  cells.forEach((line, y) => line.forEach((text, x) => {
    const row = rows[at.row + y]; const key = keys[at.col + x];
    if (row === undefined || key === undefined || !may(row, key)) refused += 1; else out.push({ row, key, text });
  }));
  return { cells: out, refused };
}
