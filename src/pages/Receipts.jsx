import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtDate, fmtDateTime, moneyWords, useLocation, navigate, toLocalInput } from '../lib.js';
import { PageHead, Modal, Field, Badge, Empty, MoneyInput, Link, FilterBar, Combo, Tabs, dateRange } from '../ui.jsx';
import { CompanyHead } from '../print.jsx';

const KIND = { collect: 'Phiếu thu', refund: 'Phiếu chi hoàn tiền' };

export function MoneyTabs({ value }) {
  return <Tabs label="Thu tiền và công nợ" value={value} onChange={(k) => navigate(k)} tabs={[['/cong-no', 'Công nợ khách'], ['/thu-tien', 'Phiếu thu']]} />;
}

// Collect from (or refund to) a customer; `order` fixes the money on one order.
export function ReceiptForm({ config, kind = 'collect', customerId = '', order, giveBack, onClose, onSaved }) {
  const { data: customers } = useApi('/api/customers');
  const [form, setForm] = useState({ customer_id: customerId, amount: order ? order.remaining : giveBack ? giveBack.pending : 0, method: config.paymentMethods[0], note: '', occurred_at: toLocalInput() });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const customer = customers?.find((c) => c.id === form.customer_id);
  const suggest = giveBack ? giveBack.pending : order ? order.remaining : kind === 'refund' ? customer?.credit : Math.max(0, customer?.receivable ?? 0);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { onSaved(await api('/api/receipts', 'POST', { ...form, kind, order_id: order?.id, return_id: giveBack?.id, occurred_at: new Date(form.occurred_at).toISOString() })); } catch (x) { setError(x.message); setBusy(false); }
  }
  return <Modal title={giveBack ? `Hoàn tiền ${giveBack.number}` : kind === 'refund' ? 'Hoàn tiền cho khách' : order ? `Thu tiền ${order.number}` : 'Thu tiền khách'} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="receipt-form" disabled={busy || !form.amount || !form.customer_id}>Lưu phiếu</button></>}>
    <form id="receipt-form" className="form-grid" onSubmit={save}>
      <Field label={config.labels.customer} wide>{customerId ? <b>{customer?.name}</b> : <Combo label={config.labels.customer} value={form.customer_id} placeholder="Tìm theo tên, SĐT" onPick={(v) => set('customer_id', v)}
        options={(customers ?? []).map((c) => ({ id: c.id, label: c.name, sub: [c.phone, c.receivable > 0 && 'nợ ' + fmtMoney(c.receivable)].filter(Boolean).join(' · ') }))} />}</Field>
      <Field label="Số tiền" hint={suggest > 0 && <button type="button" className="linkish" onClick={() => set('amount', suggest)}>{kind === 'refund' ? 'Hoàn hết' : 'Thu đủ'} {fmtMoney(suggest)}</button>}>
        <MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>
      <Field label="Hình thức"><select value={form.method} onChange={(e) => set('method', e.target.value)}>{config.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select></Field>
      <Field label="Thời gian"><input type="datetime-local" value={form.occurred_at} onChange={(e) => set('occurred_at', e.target.value)} required /></Field>
      <Field label="Ghi chú"><input value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={300} /></Field>
      {!order && kind === 'collect' && <p className="muted small wide">Tiền được trừ vào nợ đầu kỳ trước, rồi đến các đơn đã giao lâu nhất. Phần dư giữ lại làm tiền khách trả trước.</p>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

function ReceiptDetail({ id, config, onClose, onChanged, toast }) {
  const { data: r, error, reload } = useApi('/api/receipts/' + id);
  const [err, setErr] = useState('');
  async function cancel() {
    if (!window.confirm(`Hủy ${r.number}? Công nợ của khách sẽ được tính lại.`)) return;
    try { await api(`/api/receipts/${id}/cancel`, 'POST', {}); reload(); onChanged(); toast(`Đã hủy ${r.number}.`); } catch (e) { setErr(e.message); }
  }
  return <Modal title={r ? `${KIND[r.kind]} ${r.number}` : 'Đang tải…'} onClose={onClose}
    footer={r && <><button className="button" onClick={() => window.print()}>In phiếu</button>{!r.cancelled && <button className="button danger" onClick={cancel}>Hủy phiếu</button>}</>}>
    {error && <p className="form-error">{error}</p>}
    {r && <div className="printable"><div className="print-only"><CompanyHead config={config} /></div>
      <div className="print-only print-head"><h2>{KIND[r.kind].toUpperCase()}</h2><p>Số: {r.number} · Ngày {fmtDate(r.occurred_at)}</p></div>
      <dl className="facts">
        <div className="wide"><dt>{r.kind === 'collect' ? 'Người nộp tiền' : 'Người nhận tiền'}</dt><dd><Link to={'/khach-hang?open=' + r.customer_id}>{r.customer_name}</Link></dd></div>
        {r.customer_address && <div className="wide"><dt>Địa chỉ</dt><dd>{r.customer_address}</dd></div>}
        <div><dt>Số tiền</dt><dd><b>{fmtMoney(r.amount)} {config.currency.symbol}</b></dd></div><div><dt>Hình thức</dt><dd>{r.method}</dd></div>
        {config.currency.code === 'VND' && <div className="wide"><dt>Bằng chữ</dt><dd>{moneyWords(r.amount)}</dd></div>}
        <div><dt>Thời gian</dt><dd>{fmtDateTime(r.occurred_at)}</dd></div>
        <div><dt>{r.return_id ? config.labels.return : config.labels.order}</dt><dd>{r.return_id ? <Link to={'/tra-hang?open=' + r.return_id}>{r.return_number}</Link> : r.order_id ? <Link to={'/don-hang?open=' + r.order_id}>{r.order_number}</Link> : 'Trừ công nợ chung'}</dd></div>
        <div className="no-print"><dt>Trạng thái</dt><dd><Badge tone={r.cancelled ? 'red' : 'green'}>{r.cancelled ? 'Đã hủy' : 'Đã ghi sổ'}</Badge></dd></div>
        {r.note && <div className="wide"><dt>Nội dung</dt><dd>{r.note}</dd></div>}
      </dl>
      <div className="print-only signatures"><div>Người lập</div><div>{r.kind === 'collect' ? 'Người nộp' : 'Người nhận'}</div><div>Thủ quỹ</div></div></div>}
    {err && <p className="form-error" role="alert">{err}</p>}
  </Modal>;
}

export default function Receipts({ config, toast }) {
  const openId = new URLSearchParams(useLocation().split('?')[1]).get('open');
  const [q, setQ] = useState(''); const [f, setF] = useState({ time: null, kind: '', method: '', status: '', customer: '' });
  const [open, setOpen] = useState(openId); const [adding, setAdding] = useState(false);
  useEffect(() => setOpen(openId), [openId]);
  const { data: customers } = useApi('/api/customers');
  const [from, to] = dateRange(f.time);
  const params = new URLSearchParams(Object.entries({ q, from, to, kind: f.kind, method: f.method, status: f.status, customer: f.customer }).filter(([, v]) => v));
  const { data, error, reload } = useApi('/api/receipts?' + params);
  return <>
    <PageHead title="Thu tiền và công nợ">
      <button className="button primary" onClick={() => setAdding(true)}>Thu tiền khách</button></PageHead><MoneyTabs value="/thu-tien" />
    <FilterBar q={q} onQ={setQ} placeholder="Tìm theo số phiếu, khách, số đơn" values={f} onChange={setF} fields={[
      { key: 'time', label: 'Thời gian', type: 'daterange' },
      { key: 'kind', label: 'Loại phiếu', type: 'segmented', options: [['collect', 'Phiếu thu'], ['refund', 'Hoàn tiền']] },
      { key: 'method', label: 'Hình thức', type: 'select', options: config.paymentMethods.map((m) => [m, m]) },
      { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) },
      { key: 'status', label: 'Trạng thái', type: 'segmented', options: [['ok', 'Đã ghi sổ'], ['cancelled', 'Đã hủy']] },
    ]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table roomy t-receipt">
      <thead><tr><th>Phiếu</th><th>{config.labels.customer}</th><th>Trừ vào</th><th>Hình thức</th><th className="num">Số tiền</th></tr></thead>
      <tbody>{data?.rows.map((r) => <tr key={r.id} className="clickable" onClick={() => setOpen(r.id)}>
        <td><b>{r.number}</b>{r.kind === 'refund' && <Badge tone="amber">Hoàn tiền</Badge>}{r.cancelled && <Badge tone="red">Đã hủy</Badge>}<small>{fmtDateTime(r.occurred_at)}</small></td>
        <td>{r.customer_name}{r.note && <small className="clip">{r.note}</small>}</td><td>{r.order_number ?? r.return_number ?? 'Công nợ chung'}</td><td>{r.method}</td>
        <td className={'num ' + (r.cancelled ? 'muted' : r.kind === 'refund' ? 'text-danger' : '')}><b>{r.kind === 'refund' ? '−' : ''}{fmtMoney(r.amount)}</b></td></tr>)}</tbody>
      {data?.count > 0 && <tfoot><tr><td colSpan={4}>{data.count} phiếu{data.refunded > 0 && <span className="muted"> · đã hoàn lại {fmtMoney(data.refunded)}</span>}</td><td className="num">{fmtMoney(data.collected)}</td></tr></tfoot>}</table>
      {data && !data.count && <Empty>Không có phiếu nào phù hợp.</Empty>}</div>
    {open && <ReceiptDetail id={open} config={config} toast={toast} onChanged={reload} onClose={() => { setOpen(null); if (openId) navigate('/thu-tien'); }} />}
    {adding && <ReceiptForm config={config} onClose={() => setAdding(false)} onSaved={(r) => { setAdding(false); reload(); toast(`Đã lưu ${r.number}.`); }} />}
  </>;
}
