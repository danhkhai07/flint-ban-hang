import { useState } from 'react';
import { DOC_TYPES, STATUS, statusTone } from '../../inventory/labels';
import { useApi, message } from '../../../shared/api';
import { fmtDate, fmtMoney, normalize } from '../../../shared/format';
import { navigate } from '../../../shared/router';
import { Beside, editOver, useAlone, useLeave, useOpen } from '../../../kit/pane';
import { Link } from '../../../shared/router';
import { PageHead, Modal, Field, Empty, MoneyInput, Tabs, useForm } from '../../../kit/ui';
import { List, Person, State, Money, Entry, Info, ago, faceOf } from '../../../kit/list';
import type { DateRange } from '../../../kit/filters';
import type { PageProps } from '../../../kit/ui';
import { dateRange } from '../../../kit/filters';
import type { App, PaymentView, SupplierView } from '../../../shared/types.gen';
import type { FormEvent } from 'react';
import { cancelPayment, paySupplier, saveSupplier, supplier as supplierView, suppliers } from '../api';

type SupplierFields = Pick<SupplierView, 'code' | 'name' | 'contact' | 'phone' | 'email' | 'tax_code' | 'address' | 'note' | 'opening_payable' | 'active'>;
export function SupplierForm({ supplier, config, onClose, onSaved }: { supplier: SupplierView | null; config: App; onClose: () => void; onSaved: () => void }) {
  const { form, on } = useForm<SupplierFields>(supplier ?? { code: '', name: '', contact: '', phone: '', email: '', tax_code: '', address: '', note: '', opening_payable: 0, active: true });
  const [error, setError] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault(); setError('');
    try { const { code, name, contact, phone, email, tax_code, address, note, opening_payable, active } = form;
      await saveSupplier(supplier?.id, { code, name, contact, phone, email, tax_code, address, note, opening_payable, active }); onSaved(); }
    catch (err) { setError(message(err)); }
  }
  return <Modal title={(supplier ? 'Sửa ' : 'Thêm ') + config.labels.supplier.toLowerCase()} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="supplier-form">Lưu</button></>}>
    <form id="supplier-form" className="form-grid" onSubmit={save}>
      <Field label="Mã" hint={supplier ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={on('code')} maxLength={40} /></Field>
      <Field label="Tên"><input value={form.name} onChange={on('name')} required maxLength={200} autoFocus /></Field>
      <Field label="Người liên hệ"><input value={form.contact} onChange={on('contact')} maxLength={120} /></Field>
      <Field label="Điện thoại"><input value={form.phone} onChange={on('phone')} maxLength={60} inputMode="tel" /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={on('email')} maxLength={160} /></Field>
      <Field label="Mã số thuế"><input value={form.tax_code} onChange={on('tax_code')} maxLength={40} /></Field>
      <Field label="Địa chỉ" wide><input value={form.address} onChange={on('address')} maxLength={300} /></Field>
      <Field label="Nợ đầu kỳ" hint="Số đang nợ NCC trước khi dùng phần mềm"><MoneyInput value={form.opening_payable} onChange={on('opening_payable')} /></Field>
      <Field label="Ghi chú" wide><textarea rows={2} value={form.note} onChange={on('note')} maxLength={1000} /></Field>
      {supplier && <label className="check wide"><input type="checkbox" checked={form.active} onChange={on('active')} /> Đang giao dịch</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

function SupplierDetail({ id, config, onClose, onEdit, onChanged, toast }: PageProps & { id: string; onClose: () => void; onEdit: (supplier: SupplierView) => void; onChanged: () => void }) {
  const { data: s, error, reload } = useApi(supplierView(id));
  const [tab, setTab] = useState<'docs' | 'pay'>('docs');
  const [pay, setPay] = useState({ amount: 0, method: config.paymentMethods[0] ?? '', note: '' });
  const [err, setErr] = useState('');
  async function addPayment(e: FormEvent) {
    e.preventDefault(); setErr('');
    try { await paySupplier(id, pay); setPay({ ...pay, amount: 0, note: '' }); reload(); onChanged(); toast('Đã ghi nhận thanh toán.'); }
    catch (x) { setErr(message(x)); }
  }
  async function cancel(p: PaymentView) {
    if (!window.confirm(`Hủy khoản trả ${fmtMoney(p.amount)}? Nợ cần trả sẽ tăng lại.`)) return;
    setErr('');
    try { await cancelPayment(id, p.id); reload(); onChanged(); toast('Đã hủy khoản trả.'); } catch (x) { setErr(message(x)); }
  }
  return <Modal sheet title={s ? `${s.code} · ${s.name}` : 'Đang tải…'} onClose={onClose}
    footer={s && <><button className="button" onClick={() => onEdit(s)}>Sửa thông tin</button>
      <button className="button" onClick={() => navigate('/tra-hang-nhap/moi?supplier=' + s.id)}>Trả hàng</button>
      <button className="button primary" onClick={() => navigate('/nhap-hang/moi?supplier=' + s.id)}>Nhập hàng</button></>}>
    {error && <p className="form-error">{error}</p>}
    {s && <>
      <div className="sheet-hero"><div><span className="muted">{s.payable < 0 ? 'Đã trả trước' : 'Nợ cần trả'}</span><strong>{fmtMoney(Math.abs(s.payable))}<small> {config.currency.symbol}</small></strong></div>{!s.active && <State>Ngừng giao dịch</State>}</div>
      <Info rows={[['Tổng đã nhập', fmtMoney(s.purchased)], ['Giao dịch gần nhất', fmtDate(s.last_activity)], ['Liên hệ', s.contact], ['Điện thoại', s.phone && <a href={'tel:' + s.phone.replace(/\s/g, '')}>{s.phone}</a>], ['Địa chỉ', s.address], ['Mã số thuế', s.tax_code]]} />
      <Tabs label="Lịch sử" value={tab} onChange={setTab} tabs={[['docs', 'Nhập và trả hàng'], ['pay', 'Thanh toán']]} />
      {tab === 'docs' ? (s.documents.length ? <ul className="history">{s.documents.map((d) => <Entry key={d.id} icon={d.type === 'receipt' ? 'box' : 'undo'} title={<><Link to={DOC_TYPES[d.type].path + '?open=' + d.id}>{DOC_TYPES[d.type].short} {d.number}</Link>{d.status !== 'completed' && <> <State tone={d.status === 'cancelled' ? 'gray' : statusTone[d.status]}>{STATUS[d.status]}</State></>}</>}
        sub={fmtDate(d.occurred_at)} value={fmtMoney(d.total)} tone={d.status === 'cancelled' ? 'struck' : ''} />)}</ul> : <Empty>Chưa có giao dịch.</Empty>) : <>
        <form className="form-grid pay-box" onSubmit={addPayment}>
          <Field label="Số tiền trả"><MoneyInput value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} /></Field>
          <Field label="Hình thức"><select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
            {config.paymentMethods.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Ghi chú" wide><input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} maxLength={300} /></Field>
          <div className="wide pay-acts">{s.payable > 0 && pay.amount !== s.payable && <button type="button" className="fill" onClick={() => setPay({ ...pay, amount: s.payable })}>Trả hết {fmtMoney(s.payable)}</button>}<button className="button primary" disabled={!pay.amount}>Ghi nhận</button></div>
        </form>
        {err && <p className="form-error">{err}</p>}
        {s.payments.length ? <ul className="history">{s.payments.map((p) => <Entry key={p.id} icon="money" title={<b>{p.method}</b>} sub={[fmtDate(p.occurred_at), p.note].filter(Boolean).join(' · ')} value={fmtMoney(p.amount)} note={!p.document_id && <button type="button" className="linkish" onClick={() => cancel(p)}>Hủy</button>} />)}</ul> : <Empty>Chưa có thanh toán.</Empty>}
      </>}
    </>}
  </Modal>;
}

const areaOf = (s: SupplierView) => (s.address.split(',').at(-1) ?? '').trim();
function AloneSupplier({ id, config, toast }: PageProps & { id: string }) {
  const leave = useLeave(); const [editing, setEditing] = useState<SupplierView | null>(null); const [version, setVersion] = useState(0);
  return <Beside><SupplierDetail key={version} id={id} config={config} toast={toast} onChanged={() => {}} onClose={() => leave('/nha-cung-cap')} onEdit={setEditing} />
    {editing && <SupplierForm supplier={editing} config={config} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion(version + 1); toast('Đã lưu nhà cung cấp.'); }} />}</Beside>;
}
export default function Suppliers(props: PageProps) { const alone = useAlone(); return alone ? <AloneSupplier key={alone} id={alone} {...props} /> : <SupplierTable {...props} />; }
function SupplierTable({ config, toast }: PageProps) {
  const open = useOpen('/nha-cung-cap'); const [version, setVersion] = useState(0);
  const { data, error, reload } = useApi(suppliers);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ debt: '', active: '', activity: null as DateRange | null, area: '' });
  const [editing, setEditing] = useState<SupplierView | 'new' | null>(null);
  const [from, to] = dateRange(f.activity);
  const areas = [...new Set((data ?? []).map(areaOf).filter(Boolean))].sort();
  const rows = (data ?? []).filter((s) => (!f.debt || (f.debt === 'yes' ? s.payable > 0 : s.payable <= 0))
    && (!f.active || String(s.active) === f.active) && (!f.area || areaOf(s) === f.area)
    && (!from || (s.last_activity && s.last_activity >= from)) && (!to || (s.last_activity && s.last_activity < to))
    && normalize(`${s.code} ${s.name} ${s.phone} ${s.tax_code}`).includes(normalize(q)));
  return <>
    <PageHead title={config.labels.supplier}><button className="button primary" onClick={() => setEditing('new')}>Thêm {config.labels.supplier.toLowerCase()}</button></PageHead>
    <List name="l-supplier" rows={data && rows} error={error} onOpen={(s) => open.open(s.id)} pick={open}
      search={{ q, onQ: setQ, placeholder: 'Tìm tên, SĐT, mã, MST', values: f, onChange: setF, fields: [
        { key: 'debt', label: 'Công nợ', type: 'segmented', options: [['yes', 'Còn nợ'], ['no', 'Hết nợ']] },
        { key: 'activity', label: 'Giao dịch gần nhất', type: 'daterange' },
        { key: 'active', label: 'Trạng thái', type: 'segmented', options: [['true', 'Đang giao dịch'], ['false', 'Ngừng']] },
        { key: 'area', label: 'Khu vực', type: 'select', options: areas.map((a) => [a, a]) },
      ] }}
      mini={(s) => ({ image: <i className="face" aria-hidden="true">{faceOf(s.name)}</i>, title: s.name, value: s.payable ? fmtMoney(Math.abs(s.payable)) : '', sub: s.phone || s.code, note: s.payable > 0 ? 'cần trả' : s.payable < 0 ? 'trả trước' : ago(s.last_activity) })}
      dense={{ about: (s) => s.name, tools: [{ label: 'Sửa', keys: 'F2', run: (s) => setEditing(s) }], columns: [{ key: 'code', title: 'Mã', width: 84, value: (s) => s.code }, { key: 'name', title: config.labels.supplier, width: 280, value: (s) => s.name }, { key: 'phone', title: 'Điện thoại', width: 110, value: (s) => s.phone }, { key: 'contact', title: 'Người liên hệ', width: 150, value: (s) => s.contact }, { key: 'address', title: 'Địa chỉ', value: (s) => s.address }, { key: 'tax', title: 'Mã số thuế', width: 110, value: (s) => s.tax_code },
        { key: 'bought', title: 'Tổng mua', width: 120, as: 'money', sum: true, value: (s) => s.purchased }, { key: 'debt', title: 'Nợ cần trả', width: 120, as: 'money', sum: true, value: (s) => s.payable }, { key: 'last', title: 'Nhập gần nhất', width: 100, mid: true, value: (s) => fmtDate(s.last_activity) }] }}
      columns={[
        { key: 'who', title: config.labels.supplier, at: 'main', cell: (s) => <Person name={s.name} sub={s.phone || s.code} tag={!s.active && <State>Ngừng</State>} /> },
        { key: 'last', title: 'Nhập gần nhất', cell: (s) => <span className="quiet">{ago(s.last_activity)}</span> },
        { key: 'bought', title: 'Tổng mua', num: true, cell: (s) => <Money value={s.purchased} quiet /> },
        { key: 'debt', title: 'Nợ cần trả', num: true, at: 'end', cell: (s) => s.payable > 0 ? <Money value={s.payable} /> : s.payable < 0 ? <Money value={-s.payable} tone="text-green" sub="trả trước" /> : <span className="muted">Không nợ</span> },
      ]}
      foot={data && [`${rows.length.toLocaleString('vi-VN')} ${config.labels.supplier.toLowerCase()}`, ['Nợ cần trả', fmtMoney(rows.reduce((t, s) => t + s.payable, 0))]]}
      none={{ icon: 'truck', title: `Chưa có ${config.labels.supplier.toLowerCase()} nào`, note: 'Thêm nơi cửa hàng nhập hàng để theo dõi công nợ phải trả.', action: <button className="button primary" onClick={() => setEditing('new')}>Thêm {config.labels.supplier.toLowerCase()}</button> }} />
    {open.id && <Beside><SupplierDetail key={open.id + version} id={open.id} config={config} toast={toast} onChanged={reload} onClose={open.close} onEdit={editOver(open, setEditing)} /></Beside>}
    {editing && <SupplierForm supplier={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); setVersion(version + 1); reload(); toast('Đã lưu nhà cung cấp.'); }} />}
  </>;
}
