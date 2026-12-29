// Quotes or orders goods by goods, for the dense layout. The figures of a draft can be changed in their cells; the whole paper is then saved
// the way its form saves it, with the same checks of prices, rights and of who changed it last.
import { useContext, useState } from 'react';
import { Dense, type DenseColumn } from '../../kit/dense';
import { numberOf, type Pasting } from '../../kit/cells';
import { ymd } from '../../kit/filters';
import { PageHead, Photo, type PageProps, type Tab } from '../../kit/ui';
import { download, message, read, useApi } from '../../shared/api';
import { fmtDate, fmtDay } from '../../shared/format';
import { Link, navigate } from '../../shared/router';
import { can } from '../../shared/session';
import type { LedgerLine } from '../../shared/types.gen';
import { deleteDoc, doc as docView, docLines, ordersCsv, saveDoc } from './api';
import type { DocFilters } from './docFilters';
import { stageName, type DocKind } from './labels';
import { PrintDoc, usePrint } from './print';
import { PaperLinks } from './Sales';

const EDITS = ['qty', 'unit_price', 'discount_pct'];
export default function Ledger({ kind, base, tabs, config, toast, filters }: PageProps & { kind: DocKind; base: string; tabs: Tab[]; filters: DocFilters }) {
  const isOrder = kind === 'order'; const label = config.labels[kind]; const link = useContext(PaperLinks); const [slip, print] = usePrint(); const shop = config.salesPages;
  const { q, setQ, stage, setStage, f, setF, params, fields } = filters; const [limit, setLimit] = useState(500);
  const { data, error, reload } = useApi(docLines(kind, { ...params, limit })); const n: Record<string, number> = data?.stages ?? {}; const today = ymd(new Date());
  const draft = (r: LedgerLine) => r.status === 'draft' || (!isOrder && r.status === 'sent'); const may = (r: LedgerLine, key: string) => draft(r) && EDITS.includes(key) && can('sell');
  const late = (r: LedgerLine) => r.late_days > 0 || (['confirmed', 'partial'].includes(r.stage) && r.expected_at !== '' && r.expected_at < today);
  const columns: DenseColumn<LedgerLine>[] = [
    { key: 'day', title: 'Ngày', width: 48, mid: true, value: (r) => fmtDate(r.occurred_at).slice(0, 5) }, { key: 'number', title: isOrder ? 'Số đơn' : 'Số', width: 84, value: (r) => r.number },
    { key: 'customer', title: config.labels.customer, width: 218, value: (r) => r.customer_name }, { key: 'code', title: 'Mã hàng', width: 70, value: (r) => r.code },
    { key: 'name', title: 'Tên hàng', width: 206, value: (r) => r.name, show: (r) => <span className="thing"><Photo item={r} config={config} />{r.name}</span> }, { key: 'unit', title: 'ĐVT', width: 52, mid: true, value: (r) => r.unit },
    { key: 'qty', title: 'Số lượng', width: 72, as: 'qty', sum: true, value: (r) => r.qty }, { key: 'unit_price', title: 'Đơn giá', width: 80, as: 'money', value: (r) => r.unit_price }, { key: 'discount_pct', title: 'CK %', width: 48, as: 'pct', value: (r) => r.discount_pct },
    { key: 'discount', title: 'Tiền CK', width: 80, as: 'money', sum: true, value: (r) => r.discount }, { key: 'tax_rate', title: 'Thuế %', width: 58, as: 'pct', value: (r) => r.tax_rate }, { key: 'tax', title: 'Tiền thuế', width: 82, as: 'money', sum: true, value: (r) => r.tax },
    { key: 'total', title: 'Thành tiền', width: 92, as: 'money', sum: true, value: (r) => r.total }, ...(isOrder ? [{ key: 'delivered', title: 'Đã giao', width: 68, as: 'qty', sum: true, value: (r) => r.delivered } satisfies DenseColumn<LedgerLine>] : []),
    { key: 'staff', title: 'Nhân viên', width: 80, value: (r) => r.salesperson }, { key: 'state', title: 'Trạng thái', value: (r) => r.late_days > 0 ? `Nợ trễ ${r.late_days} ngày` : late(r) ? 'Trễ hẹn giao' : stageName(kind, r.stage, shop), tone: (r) => late(r) ? 'late' : ['confirmed', 'partial', 'sent'].includes(r.stage) && 'wait' },
    { key: 'expected', title: isOrder ? 'Hẹn giao' : 'Hiệu lực đến', width: 84, mid: true, extra: true, value: (r) => fmtDay(isOrder ? r.expected_at : r.valid_until) }, { key: 'channel', title: 'Kênh bán', width: 90, extra: true, value: (r) => r.channel }, { key: 'note', title: 'Ghi chú dòng', width: 160, extra: true, value: (r) => r.note }];

  // All changed cells of a paper are saved together, and only on top of the version that is on screen.
  async function save(cells: Pasting<LedgerLine>[]) {
    const papers = new Map<string, Pasting<LedgerLine>[]>(); const changes = new Map<Pasting<LedgerLine>, number>();
    for (const c of cells) { const v = c.text === '' ? 0 : numberOf(c.text); if (v === null || v < 0 || (c.key === 'discount_pct' && v > 100)) throw Error(`"${c.text}" không dùng được ở ô này.`); changes.set(c, c.key === 'unit_price' ? Math.round(v) : v); papers.set(c.row.doc_id, [...papers.get(c.row.doc_id) ?? [], c]); }
    try {
      for (const [id, list] of papers) {
        const d = await read(docView(kind, id)); if (d.rev !== list[0]!.row.rev) throw Error(`${d.number} vừa được sửa ở nơi khác. Bảng đã tải lại, hãy sửa lần nữa.`);
        await saveDoc(kind, id, { customer_id: d.customer_id, warehouse_id: d.warehouse_id ?? '', salesperson: d.salesperson, channel: d.channel, address: d.address, note: d.note, occurred_at: d.occurred_at, valid_until: d.valid_until, expected_at: d.expected_at, term_days: d.term_days, discount: d.discount, tax_rate: d.tax_rate, fee: d.fee, book_id: d.book_id ?? '', rev: d.rev, action: 'draft', ...link?.of(d),
          lines: d.lines.map((l) => { const own = Object.fromEntries(list.filter((c) => c.row.id === l.id).map((c) => [c.key, changes.get(c)!])); return { item_id: l.item_id, qty: l.qty, unit_price: l.unit_price, discount_pct: l.discount_pct, note: l.note, ...own }; }) });
      }
    } finally { reload(); }
  }
  const act = (fn: () => Promise<unknown>) => void fn().catch((e: unknown) => toast(message(e), 'error'));
  const sells = can('sell');
  return <>
    <PageHead title={label}>{sells && <Link className="button primary" to={base + '/moi'}>Thêm</Link>}
      {isOrder && can('reports') && <button className="button" data-key="Alt X" onClick={() => act(() => download(ordersCsv(params), 'don-hang.csv'))}>Xuất Excel</button>}</PageHead>
    <Dense name={kind} rows={data?.rows} error={error} toast={toast} columns={columns} onOpen={(r) => navigate(`${base}?open=${r.doc_id}`)} band={(r) => r.doc_id} may={may} save={sells ? save : undefined}
      about={(r) => `${r.number}, ${(stageName(kind, r.stage, shop) ?? '').toLowerCase()}`} none={`Chưa có ${label.toLowerCase()} nào`}
      tools={[sells && { label: 'Sửa', keys: 'F2', run: (r) => navigate(`${base}/${r.doc_id}/sua`), off: (r) => !draft(r) }, sells && { label: 'Nhân bản', keys: 'F9', run: (r) => navigate(`${base}/moi?copy=${r.doc_id}`) },
        sells && { label: 'Xóa', keys: 'Del', run: (r) => { if (window.confirm(`Xóa bản nháp ${r.number}?`)) act(async () => { await deleteDoc(kind, r.doc_id); reload(); toast('Đã xóa bản nháp.'); }); }, off: (r) => r.status !== 'draft' },
        { label: 'In', keys: 'Ctrl P', run: (r) => act(async () => { const d = await read(docView(kind, r.doc_id)); print(<PrintDoc doc={d} kind={kind} config={config} />, 'a4'); }) }]}
      tabs={{ label: 'Trạng thái', value: stage, onChange: setStage, tabs: tabs.map(([k, l]) => [k, k === 'accepted' ? stageName(kind, k, shop) ?? l : l, data ? (k === '' ? n.all : k === 'open' ? (n.confirmed ?? 0) + (n.partial ?? 0) : n[k]) ?? 0 : undefined]) }}
      search={{ q, onQ: setQ, placeholder: 'Tìm số, khách, SĐT', values: f, onChange: setF, fields }}
      more={data && data.count > data.shown ? { text: `Đang hiện ${data.shown} trong ${data.count} ${label.toLowerCase()}, tải thêm`, load: () => setLimit(limit + 500) } : null} />{slip}
  </>;
}
