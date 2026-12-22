import React, { useMemo, useState } from 'react';
import { api, useApi, normalize } from '../lib.js';
import { Modal, Field } from '../ui.jsx';
import { parseText, readSheet } from '../sheet.js';

// [key, label, other headings people use]
const FIELDS = {
  items: [['code', 'Mã hàng', 'ma', 'sku', 'ma san pham', 'code'], ['name', 'Tên hàng', 'ten', 'ten san pham', 'name'], ['unit', 'Đơn vị tính', 'dvt', 'don vi', 'unit'], ['category', 'Nhóm hàng', 'nhom', 'danh muc', 'loai', 'category'], ['barcode', 'Mã vạch', 'barcode'],
    ['price', 'Giá bán', 'gia', 'don gia', 'price'], ['cost', 'Giá vốn', 'gia nhap', 'cost'], ['qty', 'Tồn đầu', 'ton', 'ton kho', 'so luong', 'sl'], ['min_stock', 'Định mức tồn', 'ton toi thieu'], ['note', 'Ghi chú', 'mo ta']],
  customers: [['code', 'Mã khách', 'ma', 'ma khach hang', 'code'], ['name', 'Tên khách', 'ten', 'ten khach hang', 'khach hang', 'name'], ['phone', 'Điện thoại', 'sdt', 'so dien thoai', 'dien thoai', 'phone'], ['address', 'Địa chỉ', 'address'], ['group', 'Nhóm khách', 'nhom', 'loai khach'],
    ['opening_receivable', 'Nợ đầu kỳ', 'no', 'cong no', 'no hien tai'], ['credit_limit', 'Hạn mức nợ', 'han muc'], ['term_days', 'Số ngày được nợ', 'so ngay no'], ['email', 'Email'], ['tax_code', 'Mã số thuế', 'mst'], ['contact', 'Người liên hệ', 'lien he'], ['note', 'Ghi chú']],
};
const plain = (v) => normalize(String(v ?? '')).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function guess(head, fields) { const used = new Set(); return head.map((h) => { const t = plain(h); const hit = t && fields.find(([k, label, ...other]) => !used.has(k) && [plain(label), ...other].includes(t)); if (hit) used.add(hit[0]); return hit?.[0] ?? ''; }); }

export default function Import({ kind, config, onClose, onDone }) {
  const fields = [...FIELDS[kind], ...(kind === 'items' ? config.itemFields.map((f) => [f.id, f.label]) : [])]; const noun = kind === 'items' ? config.labels.itemShort : 'khách';
  const [sheet, setSheet] = useState(null); const [columns, setColumns] = useState([]); const [text, setText] = useState(''); const [check, setCheck] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [wh, setWh] = useState('');
  const { data: warehouses } = useApi(kind === 'items' ? '/api/warehouses' : null);
  function take(rows) { if (rows.length < 2) { setError('Cần một dòng tiêu đề và ít nhất một dòng dữ liệu.'); return; } setError(''); setCheck(null); setSheet(rows); setColumns(guess(rows[0], fields)); }
  const rows = useMemo(() => sheet?.slice(1).map((r) => Object.fromEntries(columns.map((k, i) => [k, r[i] ?? '']).filter(([k]) => k))) ?? [], [sheet, columns]);
  const send = async (extra) => { setBusy(true); setError(''); try { return await api('/api/import/' + kind, 'POST', { rows, warehouse_id: wh, ...extra }); } catch (e) { setError(e.message); return null; } finally { setBusy(false); } };
  const good = check ? check.created + check.updated : 0; const nameless = !columns.includes('name') && !(kind === 'customers' && columns.includes('phone'));
  async function template() { const url = URL.createObjectURL(new Blob(['﻿' + fields.map(([, l]) => l).join(',') + '\n'], { type: 'text/csv' })); const a = Object.assign(document.createElement('a'), { href: url, download: kind === 'items' ? 'mau-hang-hoa.csv' : 'mau-khach-hang.csv' }); a.click(); URL.revokeObjectURL(url); }
  return <Modal wide title={`Nhập ${noun} từ Excel`} onClose={onClose} footer={sheet && <><button className="button" onClick={() => { setSheet(null); setCheck(null); }}>Chọn file khác</button>
    {check ? <button className="button primary" disabled={busy || !good} onClick={async () => { const out = await send({ skip_errors: true }); if (out) onDone(`Đã nhập ${out.created} ${noun} mới, cập nhật ${out.updated}.`); }}>{check.errors.length ? `Bỏ ${check.errors.length} dòng lỗi, nhập ${good} dòng` : `Nhập ${good} dòng`}</button>
      : <button className="button primary" disabled={busy || nameless} onClick={async () => setCheck(await send({ dry: true }))}>{busy ? 'Đang kiểm tra…' : 'Kiểm tra'}</button>}</>}>
    {!sheet ? <div className="import-start">
      <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) readSheet(f).then(take).catch((x) => setError(x.message)); }}><b>Chọn file Excel hoặc CSV</b><span className="muted">hoặc kéo file vào đây</span><input type="file" className="sr-only" accept=".xlsx,.csv,.txt,.tsv" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) readSheet(f).then(take).catch((x) => setError(x.message)); }} /></label>
      <Field label="Hoặc copy các ô trong Excel rồi dán vào đây"><textarea rows={5} value={text} onChange={(e) => { setText(e.target.value); const r = parseText(e.target.value); if (r.length > 1) take(r); }} /></Field>
      <button type="button" className="linkish" onClick={template}>Tải file mẫu</button></div>
      : check ? <div className="import-result"><p>{[check.created && `${check.created} ${noun} mới`, check.updated && `${check.updated} ${noun} đã có sẽ được cập nhật`, check.stocked && `${check.stocked} mã có tồn đầu, ghi vào ${check.warehouse}`].filter(Boolean).join(', ') || 'Không có dòng nào nhập được'}.</p>
        {check.kept_stock > 0 && <p className="notice">{check.kept_stock} mã đã có phát sinh kho nên giữ nguyên tồn hiện tại. Muốn sửa tồn thì dùng phiếu kiểm kho.</p>}
        {check.errors.length > 0 && <table className="table compact"><thead><tr><th>Dòng</th><th>Nội dung</th><th>Lỗi</th></tr></thead><tbody>{check.errors.slice(0, 100).map((e) => <tr key={e.row}><td>{e.row + 2}</td><td>{rows[e.row]?.name || rows[e.row]?.code}</td><td className="text-danger">{e.message}</td></tr>)}</tbody></table>}
        <button type="button" className="linkish" onClick={() => setCheck(null)}>Xem lại các cột</button></div>
      : <>{kind === 'items' && columns.includes('qty') && warehouses?.length > 1 && <Field label="Ghi tồn đầu vào"><select value={wh} onChange={(e) => setWh(e.target.value)}>{warehouses.filter((w) => w.active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>}
        <p className="muted">{rows.length.toLocaleString('vi-VN')} dòng. Kiểm tra tên cột đã khớp chưa, cột không cần thì để trống.</p>{nameless && <p className="notice">Chọn cột chứa tên.</p>}
        <div className="table-wrap"><table className="table compact import-table"><thead><tr>{sheet[0].map((h, i) => <th key={i}><select aria-label={`Cột ${h || i + 1}`} value={columns[i] ?? ''} onChange={(e) => setColumns(sheet[0].map((_, j) => j === i ? e.target.value : columns[j] === e.target.value ? '' : columns[j] ?? ''))}><option value="">Bỏ qua</option>{fields.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><small>{h}</small></th>)}</tr></thead>
          <tbody>{sheet.slice(1, 9).map((r, i) => <tr key={i}>{sheet[0].map((_, j) => <td key={j} className={columns[j] ? '' : 'muted'}>{typeof r[j] === 'number' ? r[j].toLocaleString('vi-VN') : r[j]}</td>)}</tr>)}</tbody></table></div></>}
    {error && <p className="form-error" role="alert">{error}</p>}</Modal>;
}
