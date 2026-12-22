import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtDateTime, useLocation, navigate, SHIP, SHIP_ACTION, SHIP_TONES } from '../lib.js';
import { PageHead, Modal, Field, Badge, Empty, Link, FilterBar, Menu, MoneyInput, Tabs, dateRange } from '../ui.jsx';

// Create (for an order) or edit a shipment.
export function ShipmentForm({ shipment, order, config, onClose, onSaved }) {
  const [form, setForm] = useState(shipment ?? { recipient: order.customer.contact || order.customer.name, phone: order.customer.phone, address: order.address || order.customer.address, carrier: '', tracking: '', packages: 1, cost: 0, cod: order.remaining, note: '' });
  const [error, setError] = useState(''); const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  async function save(e) {
    e.preventDefault(); setError(''); const { recipient, phone, address, carrier, tracking, packages, cost, cod, note } = form;
    try { onSaved(await api('/api/shipments' + (shipment ? '/' + shipment.id : ''), shipment ? 'PUT' : 'POST', { recipient, phone, address, carrier, tracking, packages, cost, cod, note, order_id: order?.id })); } catch (x) { setError(x.message); }
  }
  return <Modal title={shipment ? `Sửa ${shipment.number}` : `Tạo vận đơn cho ${order.number}`} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="ship-form">Lưu vận đơn</button></>}>
    <form id="ship-form" className="form-grid" onSubmit={save}>
      <Field label="Người nhận"><input value={form.recipient} onChange={set('recipient')} required maxLength={120} /></Field><Field label="Điện thoại"><input value={form.phone} onChange={set('phone')} required inputMode="tel" maxLength={60} /></Field>
      <Field label="Địa chỉ giao" wide><input value={form.address} onChange={set('address')} required maxLength={300} /></Field>
      <Field label="Đơn vị giao"><select value={form.carrier} onChange={set('carrier')}><option value="">Chưa chọn</option>{(config.carriers ?? []).map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Mã vận đơn"><input value={form.tracking} onChange={set('tracking')} maxLength={60} /></Field>
      <Field label="Số kiện"><input type="number" min="1" value={form.packages} onChange={set('packages')} /></Field><Field label="Phí trả đơn vị giao"><MoneyInput value={form.cost} onChange={set('cost')} placeholder="0" /></Field>
      <Field label="Tiền thu hộ (COD)" hint={order && `Đơn còn phải thu ${fmtMoney(order.remaining)}`}><MoneyInput value={form.cod} onChange={set('cod')} placeholder="0" disabled={Boolean(shipment?.receipt_number)} /></Field><Field label="Ghi chú"><input value={form.note} onChange={set('note')} maxLength={300} /></Field>
      {error && <p className="form-error wide" role="alert">{error}</p>}</form></Modal>;
}

function Step({ title, label, hint, children, onClose, onSave }) {
  const [error, setError] = useState('');
  return <Modal title={title} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="ship-step">{label}</button></>}>
    <form id="ship-step" className="form-main" onSubmit={async (e) => { e.preventDefault(); try { await onSave(Object.fromEntries(new FormData(e.currentTarget))); } catch (x) { setError(x.message); } }}>{hint && <p className="muted">{hint}</p>}{children}{error && <p className="form-error" role="alert">{error}</p>}</form></Modal>;
}

function ShipmentDetail({ id, config, onClose, onChanged, toast }) {
  const { data: h, error, reload } = useApi('/api/shipments/' + id); const [sub, setSub] = useState('');
  if (!h) return <Modal sheet title={error || 'Đang tải…'} onClose={onClose} />;
  const done = (text) => { setSub(''); reload(); onChanged(); toast(text); };
  const move = async (status, note = '') => { await api(`/api/shipments/${id}/status`, 'POST', { status, note }); done(`${h.number}: ${SHIP[status].toLowerCase()}.`); };
  const collectable = h.status === 'delivered' && h.cod_pending > 0; const forward = h.next.find((s) => ['delivered', 'shipping', 'returned'].includes(s)); const main = h.status === 'pending' ? 'handed' : h.status === 'failed' ? 'returned' : forward;
  return <><Modal sheet title={`Vận đơn ${h.number}`} sub={<p className="muted small">{fmtDateTime(h.occurred_at)}</p>} onClose={onClose}
    footer={<><Menu items={[...h.next.filter((s) => s !== main).map((s) => ({ label: SHIP_ACTION[s], danger: ['cancelled', 'failed'].includes(s), onClick: () => setSub(s) })), !['returned', 'cancelled'].includes(h.status) && { label: 'Sửa thông tin giao', onClick: () => setSub('edit') }]} />
      {main && <button className="button primary" onClick={() => setSub(main)}>{SHIP_ACTION[main]}</button>}{collectable && <button className="button primary" onClick={() => setSub('cod')}>Đã nhận tiền thu hộ</button>}</>}>
    <div className="sheet-hero"><div><span className="muted">{h.cod ? 'Thu hộ khi giao' : 'Không thu hộ'}</span><strong>{fmtMoney(h.cod)}<small> {config.currency.symbol}</small></strong>{h.cod > 0 && <span className={h.cod_pending ? 'text-warn' : 'text-green'}>{h.receipt_number ? 'Đã nhận tiền' : h.cod_pending ? 'Chưa nhận tiền' : ''}</span>}</div><Badge tone={SHIP_TONES[h.status]}>{SHIP[h.status]}</Badge></div>
    <dl className="info">{[['Người nhận', h.recipient], ['Điện thoại', <a href={'tel:' + h.phone.replace(/\s/g, '')}>{h.phone}</a>], ['Địa chỉ', h.address], ['Đơn vị giao', h.carrier], ['Mã vận đơn', h.tracking], ['Số kiện', h.packages], ['Phí trả đơn vị giao', h.cost > 0 && fmtMoney(h.cost)], ['Ghi chú', h.note],
      ['Đơn hàng', <Link to={'/don-hang?open=' + h.order_id}>{h.order_number}</Link>], ['Phiếu xuất', h.document_number && <Link to={'/xuat-kho?open=' + h.document_id}>{h.document_number}</Link>], ['Phiếu thu', h.receipt_number && <Link to={'/thu-tien?open=' + h.receipt_id}>{h.receipt_number}</Link>], ['Phiếu trả', h.return_number && <Link to={'/tra-hang?open=' + h.return_id}>{h.return_number}</Link>]]
      .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h3>Hành trình</h3><ol className="journey">{[...h.history].reverse().map((s, i) => <li key={i}><b>{SHIP[s.status]}</b><small>{fmtDateTime(s.at)}{s.note && ' · ' + s.note}</small></li>)}</ol>
  </Modal>
  {sub === 'edit' && <ShipmentForm shipment={h} config={config} onClose={() => setSub('')} onSaved={() => done('Đã lưu vận đơn.')} />}
  {sub === 'cod' && <Step title={`Nhận ${fmtMoney(h.cod_pending)} tiền thu hộ`} label="Lưu phiếu thu" hint={`Phiếu thu được ghi vào đơn ${h.order_number}.`} onClose={() => setSub('')} onSave={async (d) => { await api(`/api/shipments/${id}/cod`, 'POST', d); done('Đã ghi nhận tiền thu hộ.'); }}><Field label="Hình thức nhận"><select name="method" defaultValue={config.paymentMethods[1]}>{config.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select></Field></Step>}
  {SHIP[sub] && <Step title={`${SHIP_ACTION[sub]}: ${h.number}`} label={SHIP_ACTION[sub]} hint={sub === 'returned' ? 'Hàng được nhập lại kho và một phiếu trả hàng được lập cho đơn này.' : sub === 'cancelled' ? 'Đơn hàng và phiếu xuất vẫn giữ nguyên.' : ''} onClose={() => setSub('')} onSave={(d) => move(sub, d.note)}><Field label="Ghi chú"><input name="note" maxLength={300} placeholder="Không bắt buộc" /></Field></Step>}</>;
}

export default function Shipments({ config, toast }) {
  const openId = new URLSearchParams(useLocation().split('?')[1]).get('open'); const [open, setOpen] = useState(openId); useEffect(() => setOpen(openId), [openId]);
  const [q, setQ] = useState(''); const [state, setState] = useState(''); const [f, setF] = useState({ time: null, carrier: '', cod: '', customer: '' });
  const { data: customers } = useApi('/api/customers'); const [from, to] = dateRange(f.time);
  const params = new URLSearchParams(Object.entries({ q, state, from, to, carrier: f.carrier, cod: f.cod, customer: f.customer }).filter(([, v]) => v));
  const { data, error, reload } = useApi('/api/shipments?' + params); const n = data?.states ?? {};
  return <>
    <PageHead title={config.labels.shipment}><Link className="button primary" to="/pos">Bán giao hàng</Link></PageHead>
    <Tabs label="Trạng thái" value={state} onChange={setState} tabs={[['', 'Tất cả', n.all], ['open', 'Đang xử lý', (n.pending ?? 0) + (n.handed ?? 0) + (n.shipping ?? 0)], ['delivered', 'Đã giao', n.delivered ?? 0], ['failed', 'Thất bại', n.failed ?? 0], ['returned', 'Đã hoàn về', n.returned ?? 0], ['cancelled', 'Đã hủy', n.cancelled ?? 0]]} />
    <FilterBar q={q} onQ={setQ} placeholder="Tìm số vận đơn, mã, người nhận, SĐT" values={f} onChange={setF} fields={[{ key: 'time', label: 'Thời gian', type: 'daterange' }, { key: 'cod', label: 'Tiền thu hộ', type: 'segmented', options: [['pending', 'Đã giao, chờ nhận tiền'], ['done', 'Đã nhận tiền']] },
      { key: 'carrier', label: 'Đơn vị giao', type: 'select', options: (config.carriers ?? []).map((c) => [c, c]) }, { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) }]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table roomy t-ship">
      <thead><tr><th>Vận đơn</th><th>Người nhận</th><th>Đơn vị giao</th><th>Trạng thái</th><th className="num">Thu hộ</th></tr></thead>
      <tbody>{data?.rows.map((h) => <tr key={h.id} className="clickable" onClick={() => setOpen(h.id)}><td><b>{h.number}</b><small>{h.order_number} · {fmtDateTime(h.occurred_at)}</small></td><td>{h.recipient}<small className="clip">{h.address}</small></td><td>{h.carrier || 'Chưa chọn'}{h.tracking && <small>{h.tracking}</small>}</td>
        <td><Badge tone={SHIP_TONES[h.status]}>{SHIP[h.status]}</Badge></td><td className="num">{h.cod ? <><b>{fmtMoney(h.cod)}</b><small className={h.receipt_number ? 'text-green' : ''}>{h.receipt_number ? 'đã nhận' : h.cod_pending ? 'chưa nhận' : ''}</small></> : <span className="muted">Không</span>}</td></tr>)}</tbody>
      {data?.count > 0 && <tfoot><tr><td colSpan={4}>{data.count} vận đơn{data.cost > 0 && <span className="muted"> · phí giao đã trả {fmtMoney(data.cost)}</span>}</td><td className="num">{data.cod_pending > 0 && `Chờ nhận ${fmtMoney(data.cod_pending)}`}</td></tr></tfoot>}</table>
      {data && !data.count && <Empty>Không có vận đơn nào phù hợp.</Empty>}</div>
    {open && <ShipmentDetail key={open} id={open} config={config} toast={toast} onChanged={reload} onClose={() => { setOpen(null); if (openId) navigate('/giao-hang'); }} />}
  </>;
}
