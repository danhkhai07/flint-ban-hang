import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtQty, fmtDate, fmtDateTime, DOC_TYPES, STATUS, navigate, useLocation, toLocalInput, qtyStep, replaceUrl } from '../lib.js';
import { Icon } from '../icons.jsx';
import { PageHead, Modal, Field, Menu, Photo, statusTone, Empty, MoneyInput, ItemPicker, Link, dateRange } from '../ui.jsx';
import { List, Lead, State, Money, Line, Info, byDay, under } from '../list.jsx';

const hasMoney = (type) => type === 'receipt' || type === 'supplier_return';

function partyText(d, reasons) {
  if (d.type === 'transfer') return `${d.warehouse_name} → ${d.to_warehouse_name}`;
  if (d.type === 'issue') return reasons[d.reason] ?? '';
  if (d.type === 'count') return d.warehouse_name;
  return d.supplier_name;
}

export function DocumentDetail({ id, config, onClose, onChanged, toast }) {
  const { data: doc, error, reload } = useApi('/api/documents/' + id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const reasons = Object.fromEntries(config.issueReasons.map((r) => [r.id, r.label]));
  async function act(action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setErr('');
    try {
      if (action === 'delete') { await api('/api/documents/' + id, 'DELETE'); onChanged(); onClose(); toast('Đã xóa phiếu tạm.'); return; }
      await api(`/api/documents/${id}/${action}`, 'POST');
      reload(); onChanged(); toast(action === 'complete' ? 'Đã hoàn thành phiếu, tồn kho đã cập nhật.' : 'Đã hủy phiếu, tồn kho đã hoàn lại.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const t = doc && DOC_TYPES[doc.type];
  const money = doc && hasMoney(doc.type); const signed = (n) => (n > 0 ? '+' : '') + fmtQty(n);
  return <Modal sheet title={doc ? `${t.label} ${doc.number}` : 'Đang tải…'} sub={doc && <p className="muted small">{fmtDateTime(doc.occurred_at)}</p>} onClose={onClose}
    footer={doc && <>
      <Menu items={[{ label: 'In phiếu', onClick: () => window.print() }, doc.status === 'draft' && { label: 'Xóa phiếu tạm', danger: true, onClick: () => act('delete', 'Xóa phiếu tạm này?') },
        doc.status === 'completed' && { label: 'Hủy phiếu', danger: true, onClick: () => act('cancel', `Hủy ${doc.number}? Tồn kho sẽ được hoàn lại như trước khi lập phiếu.${doc.order ? ` Đơn ${doc.order.number} trở về trạng thái chưa xuất phần hàng này.` : ''}`) }]} />
      {doc.status === 'draft' && <><button className="button" onClick={() => navigate(`${t.path}/${doc.id}/sua`)}>Sửa</button>
        <button className="button primary" disabled={busy} onClick={() => act('complete')}>Hoàn thành</button></>}
    </>}>
    {error && <p className="form-error">{error}</p>}
    {doc && <div className="no-print">
      <div className="sheet-hero"><div>{doc.supplier_name ? <Link to={'/nha-cung-cap?open=' + doc.supplier_id}>{doc.supplier_name}</Link> : <span className="muted">{partyText(doc, reasons)}</span>}<strong>{fmtMoney(doc.total)}<small> {config.currency.symbol}</small></strong></div>
        <State tone={statusTone[doc.status]}>{STATUS[doc.status]}</State></div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <ul className="line-list">{doc.lines.map((l) => <Line key={l.id} item={l} config={config} sub={doc.type === 'count'
        ? <>Thực tế {fmtQty(l.actual_qty)} {l.unit} · {l.book_qty == null ? `đang tồn ${fmtQty(l.stock)}` : <>sổ sách {fmtQty(l.book_qty)} · lệch <span className={l.qty > 0 ? 'text-green' : l.qty < 0 ? 'text-danger' : ''}>{signed(l.qty)}</span></>}</>
        : <>{fmtQty(l.qty)} {l.unit} × {fmtMoney(l.unit_cost)}</>}>{fmtMoney(Math.round(l.qty * l.unit_cost))}</Line>)}</ul>
      {doc.type === 'count' && doc.status === 'draft' && <p className="muted small">Chênh lệch được chốt khi hoàn thành phiếu.</p>}
      <dl className="totals">
        {doc.type === 'receipt' && doc.discount > 0 && <><div><dt>Tổng tiền hàng</dt><dd>{fmtMoney(doc.subtotal)}</dd></div><div><dt>Chiết khấu</dt><dd>−{fmtMoney(doc.discount)}</dd></div></>}
        <div className="strong"><dt>{doc.type === 'count' ? 'Giá trị chênh lệch' : money ? 'Cần trả' : 'Giá trị hàng'}</dt><dd>{fmtMoney(doc.total)}</dd></div>
        {doc.type === 'receipt' && <div><dt>Đã trả nhà cung cấp</dt><dd>{fmtMoney(doc.paid)}</dd></div>}
      </dl>
      <h3>Thông tin</h3><Info rows={[[doc.type === 'transfer' ? 'Từ kho' : config.labels.warehouse, doc.warehouse_name], ['Đến kho', doc.type === 'transfer' && doc.to_warehouse_name], ['Lý do', doc.type === 'issue' && reasons[doc.reason]],
        [config.labels.order, doc.order && <Link to={'/don-hang?open=' + doc.order.id}>{doc.order.number}</Link>], ['Số chứng từ gốc', !doc.order && doc.ref], ['Ghi chú', doc.note]]} />
    </div>}
    {doc && <div className="print-only">
      <div className="print-head"><b>{config.brand.name}</b><h2>{t.label.toUpperCase()}</h2><p>Số: {doc.number} · Ngày {fmtDate(doc.occurred_at)}</p></div>
      <dl className="facts">
        <div><dt>Trạng thái</dt><dd>{STATUS[doc.status]}</dd></div>
        <div><dt>{doc.type === 'transfer' ? 'Từ kho' : config.labels.warehouse}</dt><dd>{doc.warehouse_name}</dd></div>
        {doc.type === 'transfer' && <div><dt>Đến kho</dt><dd>{doc.to_warehouse_name}</dd></div>}
        {doc.supplier_name && <div><dt>{config.labels.supplier}</dt><dd>{doc.supplier_code} · {doc.supplier_name}</dd></div>}
        {doc.type === 'issue' && <div><dt>Lý do</dt><dd>{reasons[doc.reason]}</dd></div>}
        {doc.order && <div><dt>{config.labels.order}</dt><dd>{doc.order.number}</dd></div>}
        {doc.ref && !doc.order && <div><dt>Số chứng từ gốc</dt><dd>{doc.ref}</dd></div>}
        {doc.note && <div className="wide"><dt>Ghi chú</dt><dd>{doc.note}</dd></div>}
      </dl>
      <table className="table compact">
        <thead><tr><th>#</th><th>Mã</th><th>Tên</th><th>ĐVT</th>
          {doc.type === 'count' ? <><th className="num">Tồn sổ sách</th><th className="num">Thực tế</th><th className="num">Chênh lệch</th></> : <th className="num">Số lượng</th>}
          <th className="num">{money ? 'Đơn giá' : 'Giá vốn'}</th><th className="num">Thành tiền</th></tr></thead>
        <tbody>{doc.lines.map((l, i) => <tr key={l.id}><td>{i + 1}</td><td><b>{l.code}</b></td><td>{l.name}</td><td>{l.unit}</td>
          {doc.type === 'count' ? <><td className="num">{l.book_qty == null ? fmtQty(l.stock) + '*' : fmtQty(l.book_qty)}</td><td className="num">{fmtQty(l.actual_qty)}</td><td className="num">{l.book_qty == null ? '—' : signed(l.qty)}</td></>
            : <td className="num">{fmtQty(l.qty)}</td>}
          <td className="num">{fmtMoney(l.unit_cost)}</td><td className="num">{fmtMoney(Math.round(l.qty * l.unit_cost))}</td></tr>)}</tbody>
      </table>
      {doc.type === 'count' && doc.status === 'draft' && <p>* Tồn hiện tại, chênh lệch được chốt khi hoàn thành phiếu.</p>}
      <dl className="totals">
        {doc.type === 'receipt' && <><div><dt>Tổng tiền hàng</dt><dd>{fmtMoney(doc.subtotal)}</dd></div><div><dt>Chiết khấu</dt><dd>{fmtMoney(doc.discount)}</dd></div></>}
        <div className="strong"><dt>{doc.type === 'count' ? 'Giá trị chênh lệch' : money ? 'Cần trả' : 'Giá trị hàng'}</dt><dd>{fmtMoney(doc.total)}</dd></div>
        {doc.type === 'receipt' && <div><dt>Đã trả NCC</dt><dd>{fmtMoney(doc.paid)}</dd></div>}
      </dl>
      <div className="signatures"><div>Người lập</div><div>{doc.type === 'receipt' ? 'Người giao' : 'Người nhận'}</div><div>Thủ kho</div></div>
    </div>}
  </Modal>;
}

export function DocumentList({ type, config, toast }) {
  const t = DOC_TYPES[type];
  const loc = useLocation();
  const openId = new URLSearchParams(loc.split('?')[1]).get('open');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ status: '', time: null, warehouse: '', supplier: '', reason: '' });
  const [open, setOpen] = useState(openId);
  useEffect(() => setOpen(openId), [openId]);
  const { data: warehouses } = useApi('/api/warehouses');
  const { data: suppliers } = useApi(hasMoney(type) ? '/api/suppliers' : null);
  const [from, to] = dateRange(f.time);
  const params = new URLSearchParams({ type, ...Object.fromEntries(['status', 'warehouse', 'supplier', 'reason'].filter((k) => f[k]).map((k) => [k, f[k]])),
    ...(from && { from }), ...(to && { to }), ...(q && { q }) });
  const fields = [
    { key: 'time', label: 'Thời gian', type: 'daterange' },
    { key: 'status', label: 'Trạng thái', type: 'segmented', options: [['draft', 'Phiếu tạm'], ['completed', 'Hoàn thành'], ['cancelled', 'Đã hủy']] },
    { key: 'warehouse', label: config.labels.warehouse, type: 'select', options: (warehouses ?? []).map((w) => [w.id, w.name]) },
    ...(hasMoney(type) ? [{ key: 'supplier', label: config.labels.supplier, type: 'select', options: (suppliers ?? []).map((s) => [s.id, s.name]) }] : []),
    ...(type === 'issue' ? [{ key: 'reason', label: 'Lý do xuất', type: 'select', options: config.issueReasons.map((r) => [r.id, r.label]) }] : []),
  ];
  const { data, error, reload } = useApi('/api/documents?' + params);
  const reasons = Object.fromEntries(config.issueReasons.map((r) => [r.id, r.label]));
  const done = (data ?? []).filter((d) => d.status === 'completed'); const sum = (list, k = 'total') => list.reduce((s, d) => s + d[k], 0); const owed = sum(done) - sum(done, 'paid');
  return <>
    <PageHead title={t.short}><Link className="button primary" to={t.path + '/moi'}>Tạo {t.label.toLowerCase()}</Link></PageHead>
    <List name="l-doc" rows={data} error={error} onOpen={(d) => setOpen(d.id)}
      search={{ q, onQ: setQ, placeholder: 'Tìm số phiếu, ghi chú' + (hasMoney(type) ? ', nhà cung cấp' : ''), values: f, onChange: setF, fields }}
      group={byDay((list) => { const live = list.filter((d) => d.status === 'completed'); return live.length ? fmtMoney(sum(live)) : ''; })}
      columns={[
        { key: 'who', title: type === 'transfer' ? 'Từ kho, đến kho' : type === 'issue' ? 'Lý do' : type === 'count' ? config.labels.warehouse : config.labels.supplier, at: 'main', cell: (d) => <Lead title={partyText(d, reasons)} sub={under(d.number, d.note)} /> },
        type !== 'transfer' && type !== 'count' && { key: 'wh', title: config.labels.warehouse, cell: (d) => <span className="quiet">{d.warehouse_name}</span> },
        { key: 'lines', title: 'Mặt hàng', at: 'sub', cell: (d) => <span className="quiet">{d.line_count} mặt hàng</span> },
        { key: 'state', title: 'Trạng thái', at: 'side', cell: (d) => <State tone={d.status === 'cancelled' ? 'gray' : statusTone[d.status]}>{STATUS[d.status]}</State> },
        type === 'receipt' && { key: 'paid', title: 'Đã trả', num: true, cell: (d) => <Money value={d.paid} quiet /> },
        { key: 'total', title: type === 'count' ? 'Giá trị lệch' : 'Giá trị', num: true, at: 'end', cell: (d) => <Money value={d.total} tone={d.status === 'cancelled' ? 'struck' : ''} /> },
      ]}
      foot={data && [`${data.length.toLocaleString('vi-VN')} phiếu`, type === 'receipt' && owed > 0 && ['Chưa trả khi nhập', fmtMoney(owed)], ['Đã hoàn thành', fmtMoney(sum(done))]]}
      none={{ icon: 'doc', title: `Chưa có ${t.label.toLowerCase()} nào`, note: 'Tồn kho cập nhật ngay khi phiếu được hoàn thành.', action: <Link className="button primary" to={t.path + '/moi'}>Tạo {t.label.toLowerCase()}</Link> }} />
    {open && <DocumentDetail id={open} config={config} toast={toast} onChanged={reload}
      onClose={() => { setOpen(null); if (openId) replaceUrl(t.path); }} />}
  </>;
}

export function DocumentForm({ type, id, config, toast }) {
  const t = DOC_TYPES[type];
  const { data: warehouses } = useApi('/api/warehouses');
  const { data: suppliers } = useApi(hasMoney(type) ? '/api/suppliers' : null);
  const { data: existing } = useApi(id ? '/api/documents/' + id : null);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = (warehouses ?? []).filter((w) => w.active);

  useEffect(() => {
    if (id && existing) {
      setDoc({ ...existing, occurred_at: toLocalInput(existing.occurred_at),
        lines: existing.lines.map((l) => ({ item_id: l.item_id, code: l.code, name: l.name, unit: l.unit, image: l.image, stock: l.stock, qty: l.qty, unit_cost: l.unit_cost, actual_qty: l.actual_qty, cost: l.current_cost })) });
    } else if (!id && warehouses && !doc) {
      const fromQuery = new URLSearchParams(window.location.search);
      setDoc({ type, warehouse_id: active[0]?.id ?? '', to_warehouse_id: active[1]?.id ?? '', supplier_id: fromQuery.get('supplier') ?? '',
        reason: config.issueReasons[0]?.id ?? '', note: '', ref: '', discount: 0, paid: 0, occurred_at: toLocalInput(), lines: [] });
    }
  }, [existing, warehouses]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'F3') { e.preventDefault(); document.getElementById('item-picker')?.focus(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!doc) return <p className="muted" data-wait>Đang tải…</p>;
  if (id && doc.status && doc.status !== 'draft') return <p className="form-error">Chỉ sửa được phiếu tạm.</p>;
  const set = (k, v) => setDoc((d) => ({ ...d, [k]: v }));
  const setLine = (i, k, v) => setDoc((d) => ({ ...d, lines: d.lines.map((l, j) => j === i ? { ...l, [k]: v } : l) }));
  const subtotal = doc.lines.reduce((s, l) => s + Math.round((Number(l.qty) || 0) * (hasMoney(type) ? l.unit_cost : l.cost)), 0);
  const total = subtotal - (type === 'receipt' ? Math.min(doc.discount, subtotal) : 0);

  const gap = doc.lines.reduce((s, l) => s + Math.round(((Number(l.actual_qty) || 0) - l.stock) * l.cost), 0);

  async function save(complete) {
    setBusy(true); setError('');
    try {
      const payload = { ...doc, occurred_at: new Date(doc.occurred_at).toISOString(), complete };
      const out = await api('/api/documents' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', payload);
      toast(complete ? `${out.number} đã hoàn thành, tồn kho đã cập nhật.` : `Đã lưu tạm ${out.number}.`);
      navigate(t.path + '?open=' + out.id);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return <>
    <PageHead title={(id ? 'Sửa ' : '') + t.label + (doc.number ? ' ' + doc.number : '')}>
      <Link className="button" to={t.path}>Quay lại</Link>
    </PageHead>
    <div className="doc-form">
      <div className="form-main">
      <section className="card lines-card">
        <ItemPicker warehouseId={doc.warehouse_id} exclude={doc.lines.map((l) => l.item_id)} onPick={(item) => setDoc((d) => ({ ...d, lines: [...d.lines, {
          item_id: item.id, code: item.code, name: item.name, unit: item.unit, image: item.image, stock: item.qty, cost: item.cost,
          qty: type === 'count' ? 0 : 1, unit_cost: item.cost, actual_qty: type === 'count' ? item.qty : null }] }))} />
        {doc.lines.length ? <div className="table-wrap"><table className="table lines fold">
          <thead><tr><th>Hàng</th><th className="num">Tồn kho</th>
            {type === 'count' ? <><th className="num">Thực tế</th><th className="num">Lệch</th></> : <th className="num">Số lượng</th>}
            {hasMoney(type) && <th className="num">Đơn giá</th>}<th className="num">Thành tiền</th><th /></tr></thead>
          <tbody>{doc.lines.map((l, i) => {
            const short = ['issue', 'transfer', 'supplier_return'].includes(type) && Number(l.qty) > l.stock;
            return <tr key={l.item_id}>
              <td className="line-name at-main"><div className="cell-item"><Photo item={l} config={config} /><div><b>{l.name}</b><small>{l.code} · {l.unit}</small></div></div></td>
              <td className="num muted at-low"><span className="phone">Tồn </span>{fmtQty(l.stock)}{type === 'count' && <span className="phone"> · lệch {fmtQty((Number(l.actual_qty) || 0) - l.stock)}</span>}</td>
              {type === 'count' ? <><td className="num at-qty" data-label="Thực tế"><input className="num-input" type="number" min="0" step={qtyStep()} value={l.actual_qty ?? ''} aria-label={'Thực tế ' + l.code}
                onChange={(e) => setLine(i, 'actual_qty', e.target.value)} /></td>
                <td className={'num desk ' + ((l.actual_qty - l.stock) > 0 ? 'text-green' : (l.actual_qty - l.stock) < 0 ? 'text-danger' : '')}>{fmtQty((Number(l.actual_qty) || 0) - l.stock)}</td></>
                : <td className="num at-qty" data-label="Số lượng"><input className={'num-input' + (short ? ' invalid' : '')} type="number" min="0" step={qtyStep()} value={l.qty} aria-label={'Số lượng ' + l.code}
                  onChange={(e) => setLine(i, 'qty', e.target.value)} />{short && <div className="text-danger small">Vượt tồn</div>}</td>}
              {hasMoney(type) && <td className="num at-price" data-label="Đơn giá"><MoneyInput className="num-input wide" value={l.unit_cost} aria-label={'Đơn giá ' + l.code} onChange={(v) => setLine(i, 'unit_cost', v)} /></td>}
              <td className="num at-sum">{type === 'count' ? fmtMoney(Math.round(((Number(l.actual_qty) || 0) - l.stock) * l.cost)) : fmtMoney(Math.round((Number(l.qty) || 0) * (hasMoney(type) ? l.unit_cost : l.cost)))}</td>
              <td className="at-end"><button className="icon-btn" aria-label={'Bỏ ' + l.code} onClick={() => setDoc((d) => ({ ...d, lines: d.lines.filter((_, j) => j !== i) }))}><Icon name="close" size={16} /></button></td>
            </tr>;
          })}</tbody></table></div> : <Empty>Tìm và chọn {config.labels.itemShort} ở ô phía trên để thêm vào phiếu.</Empty>}
      </section>
      <section className="card doc-facts">
        <Field label="Thời gian"><input type="datetime-local" value={doc.occurred_at} onChange={(e) => set('occurred_at', e.target.value)} /></Field>
        {type !== 'count' && <Field label="Số chứng từ gốc"><input value={doc.ref} placeholder={type === 'receipt' ? 'Số hóa đơn của nhà cung cấp' : ''} onChange={(e) => set('ref', e.target.value)} maxLength={80} /></Field>}
        <Field label="Ghi chú" wide><input value={doc.note} onChange={(e) => set('note', e.target.value)} maxLength={1000} /></Field>
      </section>
      </div>
      <aside className="card side stock-side">
        {hasMoney(type) && <Field label={config.labels.supplier}><select value={doc.supplier_id ?? ''} onChange={(e) => set('supplier_id', e.target.value)} required>
          <option value="">Chọn {config.labels.supplier.toLowerCase()}</option>
          {suppliers?.filter((s) => s.active || s.id === doc.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
        <Field label={type === 'transfer' ? 'Từ kho' : config.labels.warehouse}><select value={doc.warehouse_id} onChange={(e) => set('warehouse_id', e.target.value)}>
          {active.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
        {type === 'transfer' && <Field label="Đến kho"><select value={doc.to_warehouse_id ?? ''} onChange={(e) => set('to_warehouse_id', e.target.value)}>
          {active.filter((w) => w.id !== doc.warehouse_id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>}
        {type === 'issue' && <Field label="Lý do xuất"><select value={doc.reason} onChange={(e) => set('reason', e.target.value)}>
          {config.issueReasons.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>}
        <dl className="totals">
          <div><dt>{type === 'count' ? 'Tổng đếm được' : 'Tổng số lượng'}</dt><dd>{fmtQty(doc.lines.reduce((s, l) => s + (Number(type === 'count' ? l.actual_qty : l.qty) || 0), 0))}</dd></div>
          {type === 'receipt' && <><div><dt>Tiền hàng</dt><dd>{fmtMoney(subtotal)}</dd></div>
            <div><dt>Chiết khấu</dt><dd><MoneyInput className="total-input" placeholder="0" aria-label="Chiết khấu" value={doc.discount} onChange={(v) => set('discount', v)} /></dd></div></>}
          <div className="grand"><dt>{type === 'receipt' ? 'Cần trả' : type === 'count' ? 'Giá trị lệch' : type === 'supplier_return' ? 'Giá trị trả' : 'Theo giá vốn'}</dt><dd>{fmtMoney(type === 'count' ? gap : total)}</dd></div>
        </dl>
        {type === 'receipt' && <><Field label="Trả nhà cung cấp ngay" hint={total > 0 && doc.paid !== total && <button type="button" className="fill" onClick={() => set('paid', total)}>Trả đủ {fmtMoney(total)}</button>}>
            <MoneyInput placeholder="0" value={doc.paid} onChange={(v) => set('paid', v)} /></Field>
          {total - doc.paid > 0 && <p className="owe"><span>Ghi nợ nhà cung cấp</span><b>{fmtMoney(total - Math.min(doc.paid, total))}</b></p>}</>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="side-actions">
          <button className="button" disabled={busy} onClick={() => save(false)}>Lưu tạm</button>
          <button className="button primary" disabled={busy || !doc.lines.length} onClick={() => save(true)}>Hoàn thành</button>
        </div>
      </aside>
    </div>
  </>;
}
