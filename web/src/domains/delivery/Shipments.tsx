import { useState } from 'react';
import { SHIP, SHIP_ACTION, SHIP_TONES } from './labels';
import { useApi, message } from '../../shared/api';
import { fmtDate, fmtDateTime, fmtMoney } from '../../shared/format';
import { layoutNow } from '../../kit/layout';
import { Beside, useAlone, useLeave, useOpen } from '../../kit/pane';
import { can } from '../../shared/session';
import { Link } from '../../shared/router';
import { PageHead, Modal, Field, Menu, MoneyInput, useForm } from '../../kit/ui';
import { List, Lead, State, Money, byDay, under, Info } from '../../kit/list';
import type { DateRange } from '../../kit/filters';
import type { PageProps } from '../../kit/ui';
import { dateRange, ymd } from '../../kit/filters';
import type { App, DeliveryStatus, DocView, Shipment } from '../../shared/types.gen';
import type { FormEvent, ReactNode } from 'react';
import { moveShipment, saveShipment, shipment as shipmentView, shipments, takeCOD } from './api';
import { customers as customerList, docs } from '../sales/api';

// Create (for an order) or edit a shipment.
interface ShipFields { recipient: string; phone: string; address: string; carrier: string; tracking: string; packages: number | string; cost: number; cod: number; note: string }
export function ShipmentForm({ shipment, order, config, onClose, onSaved }: { shipment?: Shipment; order?: DocView; config: App; onClose: () => void; onSaved: (shipment: Shipment) => void }) {
  const to = order?.customer;
  const { form, on } = useForm<ShipFields>(shipment ?? { recipient: to?.contact || to?.name || '', phone: to?.phone ?? '', address: order?.address || to?.address || '', carrier: '', tracking: '', packages: 1, cost: 0, cod: order?.remaining ?? 0, note: '' });
  const [error, setError] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault(); setError(''); const { recipient, phone, address, carrier, tracking, packages, cost, cod, note } = form;
    try { onSaved(await saveShipment(shipment?.id, { recipient, phone, address, carrier, tracking, packages, cost, cod, note, order_id: order?.id })); } catch (x) { setError(message(x)); }
  }
  return <Modal title={shipment ? `Sửa ${shipment.number}` : `Tạo vận đơn cho ${order?.number ?? ''}`} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="ship-form">Lưu vận đơn</button></>}>
    <form id="ship-form" className="form-grid" onSubmit={save}>
      <Field label="Người nhận"><input value={form.recipient} onChange={on('recipient')} required maxLength={120} /></Field><Field label="Điện thoại"><input value={form.phone} onChange={on('phone')} required inputMode="tel" maxLength={60} /></Field>
      <Field label="Địa chỉ giao" wide><input value={form.address} onChange={on('address')} required maxLength={300} /></Field>
      <Field label="Đơn vị giao"><select value={form.carrier} onChange={on('carrier')}><option value="">Chưa chọn</option>{config.carriers.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Mã vận đơn"><input value={form.tracking} onChange={on('tracking')} maxLength={60} /></Field>
      <Field label="Số kiện"><input type="number" min="1" value={form.packages} onChange={on('packages')} /></Field><Field label="Phí trả đơn vị giao"><MoneyInput value={form.cost} onChange={on('cost')} placeholder="0" /></Field>
      <Field label="Tiền thu hộ (COD)" hint={order && `Đơn còn phải thu ${fmtMoney(order.remaining)}`}><MoneyInput value={form.cod} onChange={on('cod')} placeholder="0" disabled={Boolean(shipment?.receipt_number)} /></Field><Field label="Ghi chú"><input value={form.note} onChange={on('note')} maxLength={300} /></Field>
      {error && <p className="form-error wide" role="alert">{error}</p>}</form></Modal>;
}

function Step({ title, label, hint, children, onClose, onSave }: { title: string; label: string; hint?: string; children: ReactNode; onClose: () => void; onSave: (typed: string) => Promise<unknown> }) {
  const [error, setError] = useState('');
  return <Modal title={title} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="ship-step">{label}</button></>}>
    <form id="ship-step" className="form-main" onSubmit={async (e) => { e.preventDefault(); try { await onSave(String(new FormData(e.currentTarget).get('answer') ?? '')); } catch (x) { setError(message(x)); } }}>{hint && <p className="muted">{hint}</p>}{children}{error && <p className="form-error" role="alert">{error}</p>}</form></Modal>;
}

function ShipmentDetail({ id, config, onClose, onChanged, toast }: PageProps & { id: string; onClose: () => void; onChanged: () => void }) {
  const { data: h, error, reload } = useApi(shipmentView(id)); const [sub, setSub] = useState<DeliveryStatus | 'edit' | 'cod' | ''>('');
  if (!h) return <Modal sheet title={error || 'Đang tải…'} onClose={onClose} />;
  const done = (text: string) => { setSub(''); reload(); onChanged(); toast(text); };
  const move = async (status: DeliveryStatus, note: string) => { await moveShipment(id, { status, note }); done(`${h.number}: ${SHIP[status].toLowerCase()}.`); };
  const collectable = h.status === 'delivered' && h.cod_pending > 0; const forward = h.next.find((s) => ['delivered', 'shipping', 'returned'].includes(s)); const main: DeliveryStatus | undefined = h.status === 'pending' ? 'handed' : h.status === 'failed' ? 'returned' : forward;
  const step = sub === 'edit' || sub === 'cod' ? '' : sub;
  return <><Modal sheet title={`Vận đơn ${h.number}`} sub={<p className="muted small">{fmtDateTime(h.occurred_at)}</p>} onClose={onClose}
    footer={<><Menu items={[...h.next.filter((s) => s !== main).map((s) => ({ label: SHIP_ACTION[s], danger: ['cancelled', 'failed'].includes(s), onClick: () => setSub(s) })), !['returned', 'cancelled'].includes(h.status) && { label: 'Sửa thông tin giao', onClick: () => setSub('edit') }]} />
      {main && <button className="button primary" onClick={() => setSub(main)}>{SHIP_ACTION[main]}</button>}{collectable && <button className="button primary" onClick={() => setSub('cod')}>Đã nhận tiền thu hộ</button>}</>}>
    <div className="sheet-hero"><div>{h.cod > 0 ? <><span className="muted">Thu hộ khi giao</span><strong>{fmtMoney(h.cod)}<small> {config.currency.symbol}</small></strong></> : <><span className="muted">Giao cho, không thu hộ</span><strong className="name">{h.recipient}</strong></>}{h.cod > 0 && <span className={h.cod_pending ? 'text-warn' : 'text-green'}>{h.receipt_number ? 'Đã nhận tiền' : h.cod_pending ? 'Chưa nhận tiền' : ''}</span>}</div><State tone={SHIP_TONES[h.status]}>{SHIP[h.status]}</State></div>
    <Info rows={[['Người nhận', h.cod > 0 && h.recipient], ['Điện thoại', <a href={'tel:' + h.phone.replace(/\s/g, '')}>{h.phone}</a>], ['Địa chỉ', h.address], ['Đơn vị giao', h.carrier], ['Mã vận đơn', h.tracking], ['Số kiện', h.packages], ['Phí trả đơn vị giao', h.cost > 0 && fmtMoney(h.cost)], ['Ghi chú', h.note],
      ['Đơn hàng', <Link to={'/don-hang?open=' + h.order_id}>{h.order_number}</Link>], ['Phiếu xuất', h.document_number && <Link to={'/xuat-kho?open=' + h.document_id}>{h.document_number}</Link>], ['Phiếu thu', h.receipt_number && <Link to={'/thu-tien?open=' + h.receipt_id}>{h.receipt_number}</Link>], ['Phiếu trả', h.return_number && <Link to={'/tra-hang?open=' + h.return_id}>{h.return_number}</Link>]]} />
    <h3>Hành trình</h3><ol className="journey">{[...h.history].reverse().map((s, i) => <li key={i}><b>{SHIP[s.status]}</b><small>{fmtDateTime(s.at)}{s.note && ' · ' + s.note}</small></li>)}</ol>
  </Modal>
  {sub === 'edit' && <ShipmentForm shipment={h} config={config} onClose={() => setSub('')} onSaved={() => done('Đã lưu vận đơn.')} />}
  {sub === 'cod' && <Step title={`Nhận ${fmtMoney(h.cod_pending)} tiền thu hộ`} label="Lưu phiếu thu" hint={`Phiếu thu được ghi vào đơn ${h.order_number}.`} onClose={() => setSub('')} onSave={async (method) => { await takeCOD(id, { method }); done('Đã ghi nhận tiền thu hộ.'); }}><Field label="Hình thức nhận"><select name="answer" defaultValue={config.paymentMethods[1]}>{config.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select></Field></Step>}
  {step && <Step title={`${SHIP_ACTION[step]}: ${h.number}`} label={SHIP_ACTION[step]} hint={step === 'returned' ? 'Hàng được nhập lại kho và một phiếu trả hàng được lập cho đơn này.' : step === 'cancelled' ? 'Đơn hàng và phiếu xuất vẫn giữ nguyên.' : ''} onClose={() => setSub('')} onSave={(note) => move(step, note)}><Field label="Ghi chú"><input name="answer" maxLength={300} placeholder="Không bắt buộc" /></Field></Step>}</>;
}

// Orders that should have left the warehouse by now have no shipment yet, so this page would not show them.
function LateOrders() {
  const { data } = useApi(docs('order', { stage: 'open', limit: 500 })); const today = ymd(new Date()); const n = data?.rows.filter((d) => d.expected_at && d.expected_at < today).length ?? 0;
  return n > 0 && <Link className="late-note" to="/don-hang?stage=open"><b>{n} đơn trễ hẹn giao</b>, chưa xuất kho. Xem đơn</Link>;
}
export default function Shipments(props: PageProps) {
  const alone = useAlone(); const leave = useLeave();
  return alone ? <Beside><ShipmentDetail key={alone} id={alone} {...props} onChanged={() => {}} onClose={() => leave('/giao-hang')} /></Beside> : <ShipmentTable {...props} />;
}
function ShipmentTable({ config, toast }: PageProps) {
  const open = useOpen('/giao-hang');
  const [q, setQ] = useState(''); const [state, setState] = useState(''); const [f, setF] = useState({ time: null as DateRange | null, carrier: '', cod: '', customer: '' });
  const { data: customers } = useApi(customerList); const [from, to] = dateRange(f.time);
  const { data, error, reload } = useApi(shipments({ q, state, from, to, carrier: f.carrier, cod: f.cod, customer: f.customer })); const n: Record<string, number> = data?.states ?? {};
  return <>
    <PageHead title={config.labels.shipment}>{can('sell') && <Link className="button primary" to="/pos">Bán giao hàng</Link>}</PageHead>
    <List name="l-ship" rows={data?.rows} error={error} onOpen={(h) => open.open(h.id)} pick={open} head={!['side', 'top'].includes(layoutNow()) && <LateOrders />} group={byDay()}
      tabs={{ label: 'Trạng thái', value: state, onChange: setState, tabs: [['', 'Tất cả', n.all], ['open', 'Đang xử lý', (n.pending ?? 0) + (n.handed ?? 0) + (n.shipping ?? 0)], ['delivered', 'Đã giao', n.delivered ?? 0], ['failed', 'Thất bại', n.failed ?? 0], ['returned', 'Đã hoàn về', n.returned ?? 0], ['cancelled', 'Đã hủy', n.cancelled ?? 0]] }}
      search={{ q, onQ: setQ, placeholder: 'Tìm vận đơn, người nhận, SĐT', values: f, onChange: setF, fields: [{ key: 'time', label: 'Thời gian', type: 'daterange' }, { key: 'cod', label: 'Tiền thu hộ', type: 'segmented', options: [['pending', 'Đã giao, chờ nhận tiền'], ['done', 'Đã nhận tiền']] },
      { key: 'carrier', label: 'Đơn vị giao', type: 'select', options: config.carriers.map((c) => [c, c]) }, { key: 'customer', label: config.labels.customer, type: 'select', options: (customers ?? []).map((c) => [c.id, c.name]) }] }}
      mini={(h) => ({ title: h.recipient, value: h.cod ? fmtMoney(h.cod) : '', sub: `${h.number}, ${h.address}`, note: SHIP[h.status], tone: h.status === 'failed' ? 'late' : ['pending', 'handed', 'shipping'].includes(h.status) ? 'wait' : '' })}
      dense={{ about: (h) => h.number, columns: [{ key: 'day', title: 'Ngày', width: 88, mid: true, value: (h) => fmtDate(h.occurred_at) }, { key: 'number', title: 'Vận đơn', width: 90, value: (h) => h.number }, { key: 'order', title: 'Đơn hàng', width: 90, value: (h) => h.order_number }, { key: 'who', title: 'Người nhận', width: 180, value: (h) => h.recipient }, { key: 'phone', title: 'Điện thoại', width: 110, value: (h) => h.phone }, { key: 'address', title: 'Địa chỉ', value: (h) => h.address },
        { key: 'by', title: 'Đơn vị giao', width: 120, value: (h) => h.carrier }, { key: 'code', title: 'Mã vận đơn', width: 110, value: (h) => h.tracking }, { key: 'cost', title: 'Phí giao', width: 84, as: 'money', sum: true, value: (h) => h.cost }, { key: 'cod', title: 'Thu hộ', width: 100, as: 'money', sum: true, value: (h) => h.cod }, { key: 'wait', title: 'Chờ nhận', width: 100, as: 'money', sum: true, value: (h) => h.cod_pending }, { key: 'state', title: 'Trạng thái', width: 110, value: (h) => SHIP[h.status], tone: (h) => h.status === 'failed' && 'late' }] }}
      columns={[
        { key: 'who', title: 'Người nhận', at: 'main', cell: (h) => <Lead title={h.recipient} sub={under(h.number, `đơn ${h.order_number}`)} /> },
        { key: 'where', title: 'Địa chỉ', at: 'sub', width: '30%', cell: (h) => <span className="two">{h.address}</span> },
        { key: 'by', title: 'Đơn vị giao', cell: (h) => <>{h.carrier || <span className="muted">Chưa chọn</span>}{h.tracking && <small>{h.tracking}</small>}</> },
        { key: 'state', title: 'Trạng thái', at: 'side', cell: (h) => <State tone={SHIP_TONES[h.status]}>{SHIP[h.status]}</State> },
        { key: 'cod', title: 'Thu hộ', num: true, at: 'end', cell: (h) => h.cod ? <Money value={h.cod} sub={h.receipt_number ? 'đã nhận tiền' : h.cod_pending ? 'chưa nhận tiền' : ''} /> : <span className="muted">Không thu</span> },
      ]}
      foot={data && [`${data.count} vận đơn`, data.cost > 0 && ['Phí giao đã trả', fmtMoney(data.cost)], data.cod_pending > 0 && ['Tiền thu hộ chờ nhận', fmtMoney(data.cod_pending)]]}
      none={{ title: 'Chưa có vận đơn nào', note: 'Chọn Giao hàng khi bán tại quầy, hoặc tạo vận đơn từ một đơn hàng.', action: can('sell') && <Link className="button primary" to="/pos">Bán giao hàng</Link> }} />
    {open.id && <Beside><ShipmentDetail key={open.id} id={open.id} config={config} toast={toast} onChanged={reload} onClose={open.close} /></Beside>}
  </>;
}
