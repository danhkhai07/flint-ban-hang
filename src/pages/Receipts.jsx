import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtDate, fmtDateTime, moneyWords, useLocation, navigate, toLocalInput } from '../lib.js';
import { PageHead, Modal, Field, MoneyInput, Link, Combo, dateRange } from '../ui.jsx';
import { List, Lead, State, Money, Info, byDay, clock, under } from '../list.jsx';
import { CompanyHead } from '../print.jsx';

const KIND = { collect: 'Phiếu thu', refund: 'Phiếu chi hoàn tiền' };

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
  return <Modal sheet title={r ? `${KIND[r.kind]} ${r.number}` : 'Đang tải…'} sub={r && <p className="muted small">{fmtDateTime(r.occurred_at)}</p>} onClose={onClose}
    footer={r && <>{!r.cancelled && <button className="button danger" onClick={cancel}>Hủy phiếu</button>}<button className="button primary" onClick={() => window.print()}>In phiếu</button></>}>
    {error && <p className="form-error">{error}</p>}
    {r && <div className="no-print">
      <div className="sheet-hero"><div><Link to={'/khach-hang?open=' + r.customer_id}>{r.customer_name}</Link><strong className={r.cancelled ? 'struck' : ''}>{fmtMoney(r.amount)}<small> {config.currency.symbol}</small></strong></div>
        <State tone={r.cancelled ? 'gray' : 'green'}>{r.cancelled ? 'Đã hủy' : 'Đã ghi sổ'}</State></div>
      <Info rows={[['Hình thức', r.method], r.return_id ? [config.labels.return, <Link to={'/tra-hang?open=' + r.return_id}>{r.return_number}</Link>] : [config.labels.order, r.order_id ? <Link to={'/don-hang?open=' + r.order_id}>{r.order_number}</Link> : 'Trừ công nợ chung'],
        ['Bằng chữ', config.currency.code === 'VND' && moneyWords(r.amount)], ['Địa chỉ', r.customer_address], ['Nội dung', r.note]]} />
    </div>}
    {r && <div className="print-only"><CompanyHead config={config} />
      <div className="print-head"><h2>{KIND[r.kind].toUpperCase()}</h2><p>Số: {r.number} · Ngày {fmtDate(r.occurred_at)}</p></div>
      <dl className="facts">
        <div className="wide"><dt>{r.kind === 'collect' ? 'Người nộp tiền' : 'Người nhận tiền'}</dt><dd>{r.customer_name}</dd></div>
        {r.customer_address && <div className="wide"><dt>Địa chỉ</dt><dd>{r.customer_address}</dd></div>}
        <div><dt>Số tiền</dt><dd><b>{fmtMoney(r.amount)} {config.currency.symbol}</b></dd></div><div><dt>Hình thức</dt><dd>{r.method}</dd></div>
        {config.currency.code === 'VND' && <div className="wide"><dt>Bằng chữ</dt><dd>{moneyWords(r.amount)}</dd></div>}
        <div><dt>Thời gian</dt><dd>{fmtDateTime(r.occurred_at)}</dd></div>
        <div><dt>{r.return_id ? config.labels.return : config.labels.order}</dt><dd>{r.return_number ?? r.order_number ?? 'Trừ công nợ chung'}</dd></div>
        {r.cancelled && <div><dt>Trạng thái</dt><dd>Đã hủy</dd></div>}
        {r.note && <div className="wide"><dt>Nội dung</dt><dd>{r.note}</dd></div>}
      </dl>
      <div className="signatures"><div>Người lập</div><div>{r.kind === 'collect' ? 'Người nộp' : 'Người nhận'}</div><div>Thủ quỹ</div></div></div>}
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
  const [limit, setLimit] = useState(100); useEffect(() => setLimit(100), [String(params)]);
  const { data, error, reload } = useApi(`/api/receipts?${params}&limit=${limit}`);
  return <>
    <PageHead title="Thu tiền và công nợ">
      <button className="button primary" onClick={() => setAdding(true)}>Thu tiền khách</button></PageHead>
    <List name="l-receipt" rows={data?.rows.map((r) => ({ ...r, dim: r.cancelled }))} error={error} onOpen={(r) => setOpen(r.id)} count={data?.count} onMore={() => setLimit(limit + 200)}
      group={byDay((list) => { const n = list.reduce((s, r) => r.cancelled ? s : s + (r.kind === 'refund' ? -r.amount : r.amount), 0); return (n < 0 ? '−' : '') + fmtMoney(Math.abs(n)); }, data?.count > data?.rows.length)}
      search={{ q, onQ: setQ, placeholder: 'Tìm số phiếu, khách, số đơn', values: f, onChange: setF, fields: [
      { key: 'time', label: 'Thời gian', type: 'daterange' },
      { key: 'kind', label: 'Loại phiếu', type: 'segmented', options: [['collect', 'Phiếu thu'], ['refund', 'Hoàn tiền']] },
      { key: 'method', label: 'Hình thức', type: 'select', options: config.paymentMethods.map((m) => [m, m]) },
      { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) },
      { key: 'status', label: 'Trạng thái', type: 'segmented', options: [['ok', 'Đã ghi sổ'], ['cancelled', 'Đã hủy']] },
    ] }}
      columns={[
        { key: 'who', title: config.labels.customer, at: 'main', cell: (r) => <Lead title={r.customer_name} sub={under(`${r.number} · ${clock(r.occurred_at)}`)} tag={r.cancelled ? <State>Đã hủy</State> : r.kind === 'refund' && <State tone="amber">Hoàn tiền</State>} /> },
        { key: 'for', title: 'Nội dung', at: 'sub', width: '32%', cell: (r) => <>{r.order_number ? `Đơn ${r.order_number}` : r.return_number ? `Trả hàng ${r.return_number}` : 'Trừ công nợ chung'}{r.note && <small className="one">{r.note}</small>}</> },
        { key: 'method', title: 'Hình thức', at: 'side', cell: (r) => <span className="quiet">{r.method}</span> },
        { key: 'amount', title: 'Số tiền', num: true, at: 'end', cell: (r) => <Money value={(r.kind === 'refund' ? '−' : '') + fmtMoney(r.amount)} tone={r.cancelled ? 'struck' : r.kind === 'refund' ? 'text-danger' : ''} /> },
      ]}
      foot={data && [`${data.count.toLocaleString('vi-VN')} phiếu`, data.refunded > 0 && ['Đã hoàn lại', fmtMoney(data.refunded)], ['Đã thu', fmtMoney(data.collected)]]}
      none={{ icon: 'money', title: 'Chưa có phiếu thu nào', note: 'Tiền khách trả ở quầy hoặc trả nợ đều được ghi ở đây.' }} />
    {open && <ReceiptDetail id={open} config={config} toast={toast} onChanged={reload} onClose={() => { setOpen(null); if (openId) navigate('/thu-tien'); }} />}
    {adding && <ReceiptForm config={config} onClose={() => setAdding(false)} onSaved={(r) => { setAdding(false); reload(); toast(`Đã lưu ${r.number}.`); }} />}
  </>;
}
