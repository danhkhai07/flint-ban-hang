import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtQty, fmtDateTime, useLocation, navigate } from '../lib.js';
import { PageHead, Modal, Badge, Link, Menu, dateRange } from '../ui.jsx';
import { List, Lead, Goods, State, Money, byDay, under } from '../list.jsx';
import { ReturnSlip, usePrint } from '../print.jsx';
import { ReceiptForm } from './Receipts.jsx';

const stateOf = (r) => r.cancelled ? ['red', 'Đã hủy'] : r.pending > 0 ? ['amber', 'Chờ hoàn tiền'] : ['green', 'Đã xong'];

function ReturnDetail({ id, config, onClose, onChanged, toast }) {
  const { data: r, error, reload } = useApi('/api/returns/' + id); const [refunding, setRefunding] = useState(false); const [err, setErr] = useState(''); const [slip, print] = usePrint();
  async function cancel() {
    if (!window.confirm(`Hủy ${r.number}? Hàng sẽ được trừ lại khỏi kho${r.refunded ? ' và phiếu hoàn tiền kèm theo cũng bị hủy' : ''}.`)) return;
    try { await api(`/api/returns/${id}/cancel`, 'POST', {}); setErr(''); reload(); onChanged(); toast(`Đã hủy ${r.number}.`); } catch (e) { setErr(e.message); }
  }
  if (!r) return <Modal sheet title={error || 'Đang tải…'} onClose={onClose} />;
  const [tone, text] = stateOf(r); const money = (label, value, strong) => <div className={strong ? 'strong' : ''}><dt>{label}</dt><dd>{value}</dd></div>;
  return <><Modal sheet title={`Phiếu trả ${r.number}`} sub={<p className="muted small">{fmtDateTime(r.occurred_at)}</p>} onClose={onClose}
    footer={<><Menu items={[{ label: 'In phiếu trả hàng', onClick: () => print(<ReturnSlip doc={r} config={config} />) }, !r.cancelled && { label: 'Hủy phiếu trả', danger: true, onClick: cancel }]} />
      {r.pending > 0 && <button className="button primary" onClick={() => setRefunding(true)}>Hoàn tiền {fmtMoney(r.pending)}</button>}</>}>
    <div className="sheet-hero"><div><Link to={'/khach-hang?open=' + r.customer_id}>{r.customer_name}</Link><strong>{fmtMoney(r.total)}<small> {config.currency.symbol}</small></strong></div><Badge tone={tone}>{text}</Badge></div>
    {err && <p className="form-error" role="alert">{err}</p>}
    <ul className="line-list">{r.lines.map((l) => <li key={l.id}><div><b>{l.name}</b><small>{l.code} · {fmtQty(l.qty)} {l.unit}</small></div><span className="num">{fmtMoney(l.amount)}</span></li>)}</ul>
    <dl className="totals">{r.deduction > 0 && <>{money('Giá trị hàng trả', fmtMoney(r.goods))}{money(`Khấu trừ: ${r.deduction_note}`, '−' + fmtMoney(r.deduction))}</>}{money('Trả lại khách', fmtMoney(r.total), true)}
      {r.debt_offset > 0 && money('Trừ vào nợ của đơn', fmtMoney(r.debt_offset))}{r.refunded > 0 && money('Đã hoàn tiền', fmtMoney(r.refunded))}{!r.cancelled && r.total - r.debt_offset - r.refunded - r.pending > 0 && money('Đã trừ vào nợ khác của khách', fmtMoney(r.total - r.debt_offset - r.refunded - r.pending))}{r.pending > 0 && money('Còn phải hoàn', fmtMoney(r.pending))}</dl>
    <h3>Thông tin</h3><dl className="info">{[['Từ đơn', <Link to={'/don-hang?open=' + r.order_id}>{r.order_number}</Link>], ['Lý do', r.reason], ['Nhập lại', r.warehouse_name], ['Nhân viên', r.salesperson], ['Ghi chú', r.note],
      ['Phiếu hoàn tiền', r.receipts.length > 0 && r.receipts.map((x) => <Link key={x.id} to={'/thu-tien?open=' + x.id}>{x.number} </Link>)]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </Modal>{refunding && <ReceiptForm config={config} kind="refund" customerId={r.customer_id} giveBack={r} onClose={() => setRefunding(false)} onSaved={(x) => { setRefunding(false); reload(); onChanged(); toast(`Đã lưu ${x.number}.`); }} />}{slip}</>;
}

export default function Returns({ config, toast }) {
  const openId = new URLSearchParams(useLocation().split('?')[1]).get('open'); const [open, setOpen] = useState(openId); useEffect(() => setOpen(openId), [openId]);
  const [q, setQ] = useState(''); const [state, setState] = useState(''); const [f, setF] = useState({ time: null, reason: '', customer: '', warehouse: '' });
  const { data: customers } = useApi('/api/customers'); const { data: warehouses } = useApi('/api/warehouses'); const [from, to] = dateRange(f.time);
  const params = new URLSearchParams(Object.entries({ q, state, from, to, reason: f.reason, customer: f.customer, warehouse: f.warehouse }).filter(([, v]) => v));
  const { data, error, reload } = useApi('/api/returns?' + params);
  return <>
    <PageHead title={config.labels.return}><Link className="button primary" to="/don-hang?stage=delivered">Chọn đơn để trả hàng</Link></PageHead>
    <List name="l-return" rows={data?.rows} error={error} onOpen={(r) => setOpen(r.id)} group={byDay()}
      tabs={{ label: 'Trạng thái', value: state, onChange: setState, tabs: [['', 'Tất cả'], ['pending', 'Chờ hoàn tiền'], ['done', 'Đã xong'], ['cancelled', 'Đã hủy']] }}
      search={{ q, onQ: setQ, placeholder: 'Tìm số phiếu, số đơn, khách', values: f, onChange: setF, fields: [
      { key: 'time', label: 'Thời gian', type: 'daterange' }, { key: 'reason', label: 'Lý do', type: 'select', options: [...(config.returnReasons ?? []), config.failedDeliveryReason].filter(Boolean).map((r) => [r, r]) },
      { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) },
      ...(warehouses?.length > 1 ? [{ key: 'warehouse', label: 'Nhập lại ' + config.labels.warehouse.toLowerCase(), type: 'select', options: warehouses.map((w) => [w.id, w.name]) }] : [])] }}
      columns={[
        { key: 'who', title: config.labels.customer, at: 'main', cell: (r) => <Lead title={r.customer_name} sub={under(r.number, `từ đơn ${r.order_number}`)} /> },
        { key: 'goods', title: 'Hàng trả', at: 'sub', width: '28%', cell: (r) => <Goods goods={r.goods} count={r.line_count} /> },
        { key: 'why', title: 'Lý do', cell: (r) => r.reason },
        { key: 'state', title: 'Trạng thái', at: 'side', cell: (r) => { const [tone, text] = stateOf(r); return <State tone={tone}>{text}</State>; } },
        { key: 'total', title: 'Trả lại khách', num: true, at: 'end', cell: (r) => <Money value={r.total} sub={r.pending > 0 && `còn hoàn ${fmtMoney(r.pending)}`} /> },
      ]}
      foot={data && [`${data.count} phiếu`, data.pending > 0 && ['Còn phải hoàn', fmtMoney(data.pending)], ['Tổng', fmtMoney(data.total)]]}
      none={{ icon: 'undo', title: 'Chưa có khách trả hàng', note: 'Mở đơn đã giao rồi chọn Khách trả hàng. Hàng sẽ nhập lại kho và trừ vào công nợ.' }} />
    {open && <ReturnDetail key={open} id={open} config={config} toast={toast} onChanged={reload} onClose={() => { setOpen(null); if (openId) navigate('/tra-hang'); }} />}
  </>;
}
