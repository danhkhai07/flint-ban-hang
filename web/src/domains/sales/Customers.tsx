import { useState } from 'react';
import { ORDER_STAGES, QUOTE_STAGES, TONES } from './labels';
import { useApi, message, read } from '../../shared/api';
import { fmtDate, fmtDay, fmtMoney, normalize } from '../../shared/format';
import { navigate } from '../../shared/router';
import { isDense } from '../../kit/layout';
import { Beside, editOver, useAlone, useLeave, useOpen } from '../../kit/pane';
import { can } from '../../shared/session';
import { Link } from '../../shared/router';
import { PageHead, Modal, Field, Empty, MoneyInput, Meter, Tabs, useForm } from '../../kit/ui';
import { List, Person, State, Money, Entry, Info, ago, faceOf } from '../../kit/list';
import { ReceiptForm } from './Receipts';
import Import from '../importing/Import';
import type { DateRange } from '../../kit/filters';
import type { PageProps, Tab } from '../../kit/ui';
import { dateRange } from '../../kit/filters';
import type { App, CustomerRow } from '../../shared/types.gen';
import type { FormEvent } from 'react';
import { customer as customerView, customers, saveCustomer } from './api';

type Loose<T, K extends keyof T> = Omit<T, K> & Record<K, number | string>; // typed numbers stay text until the server reads them
type CustomerFields = Loose<Pick<CustomerRow, 'code' | 'name' | 'contact' | 'phone' | 'email' | 'tax_code' | 'address' | 'group_id' | 'note' | 'opening_receivable' | 'credit_limit' | 'term_days' | 'active'>, 'term_days'>;
export function CustomerForm({ customer, config, onClose, onSaved }: { customer?: CustomerRow | null; config: App; onClose: () => void; onSaved: (id: string) => void }) {
  const { form, on } = useForm<CustomerFields>(customer ?? { code: '', name: '', contact: '', phone: '', email: '', tax_code: '', address: '', group_id: config.customerGroups[0]?.id ?? '', note: '',
    opening_receivable: 0, credit_limit: 0, term_days: config.defaultTermDays, active: true });
  const [error, setError] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault(); e.stopPropagation(); setError('');
    const { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active } = form;
    try {
      const out = await saveCustomer(customer?.id, { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active });
      onSaved(out.id);
    } catch (err) { setError(message(err)); }
  }
  return <Modal title={(customer ? 'Sửa ' : 'Thêm ') + config.labels.customer.toLowerCase()} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="customer-form">Lưu</button></>}>
    <form id="customer-form" className="form-grid" onSubmit={save}>
      <Field label="Tên"><input value={form.name} onChange={on('name')} required maxLength={200} autoFocus /></Field>
      <Field label="Điện thoại"><input value={form.phone} onChange={on('phone')} maxLength={60} inputMode="tel" /></Field>
      <Field label="Nhóm khách" hint={(() => { const g = config.customerGroups.find((x) => x.id === form.group_id); return g?.discount ? `Tự chiết khấu ${g.discount}% khi ${config.salesPages ? 'lên đơn' : 'báo giá'}` : ''; })()}>
        <select value={form.group_id} onChange={on('group_id')}><option value="">Không phân nhóm</option>{config.customerGroups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></Field>
      <Field label="Địa chỉ"><input value={form.address} onChange={on('address')} maxLength={300} /></Field>
      {config.salesPages && <><Field label="Số ngày được nợ" hint="0 là thanh toán ngay khi giao"><input type="number" min="0" max="3650" value={form.term_days} onChange={on('term_days')} /></Field>
      <Field label="Hạn mức nợ" hint="Bỏ trống là không giới hạn"><MoneyInput value={form.credit_limit} onChange={on('credit_limit')} /></Field></>}
      <details className="wide more-fields" open={Boolean(customer)}><summary>Thông tin thêm</summary><div className="form-grid">
      <Field label="Mã" hint={customer ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={on('code')} maxLength={40} /></Field>
      <Field label="Người liên hệ"><input value={form.contact} onChange={on('contact')} maxLength={120} /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={on('email')} maxLength={160} /></Field>
      <Field label="Mã số thuế"><input value={form.tax_code} onChange={on('tax_code')} maxLength={40} /></Field>
      {config.salesPages && <Field label="Nợ đầu kỳ" hint="Số khách đang nợ trước khi dùng phần mềm"><MoneyInput value={form.opening_receivable} onChange={on('opening_receivable')} /></Field>}
      <Field label="Ghi chú" wide><textarea rows={2} value={form.note} onChange={on('note')} maxLength={1000} /></Field></div></details>
      {customer && <label className="check wide"><input type="checkbox" checked={form.active} onChange={on('active')} /> Đang giao dịch</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

const MOVE_ICONS: Record<string, string> = { delivery: 'truck', collect: 'money', refund: 'money', return: 'undo' };
const MOVES: Record<string, string> = { delivery: 'Giao hàng', collect: 'Thu tiền', refund: 'Hoàn tiền', return: 'Trả hàng' };
type History = 'statement' | 'orders' | 'quotes';
export function CustomerDetail({ id, config, onClose, onEdit, onChanged, toast }: PageProps & { id: string; onClose: () => void; onEdit?: (customer: CustomerRow) => void; onChanged?: () => void }) {
  const { data: c, error, reload } = useApi(customerView(id));
  const [tab, setTab] = useState<History>('statement');
  const [pay, setPay] = useState<'collect' | 'refund' | null>(null);
  const tabs: Tab<History>[] = [['statement', 'Sổ công nợ'], ['orders', config.labels.order], ['quotes', config.labels.quote]];
  return <><Modal sheet title={c ? `${c.code} · ${c.name}` : 'Đang tải…'} onClose={onClose}
    footer={c && <>{onEdit && <button className="button" onClick={() => onEdit(c)}>Sửa thông tin</button>}
      {c.credit > 0 && <button className="button" onClick={() => setPay('refund')}>Hoàn tiền</button>}
      <button className="button" onClick={() => setPay('collect')}>Thu tiền</button>
      <button className="button primary" onClick={() => navigate('/don-hang/moi?customer=' + c.id)}>Tạo đơn</button></>}>
    {error && <p className="form-error">{error}</p>}
    {c && <>
      <div className="sheet-hero"><div><span className="muted">{c.receivable < 0 ? 'Khách trả trước' : 'Đang nợ'}</span><strong>{fmtMoney(Math.abs(c.receivable))}<small> {config.currency.symbol}</small></strong>
        {c.overdue > 0 && <span className="text-danger">Quá hạn {fmtMoney(c.overdue)}, lâu nhất {c.late_days} ngày</span>}</div>{c.group && <State>{c.group}</State>}</div>
      {c.credit_limit > 0 && <div className="limit"><Meter value={Math.max(0, Math.min(100, Math.round(c.receivable / c.credit_limit * 100)))} tone={c.receivable > c.credit_limit ? 'late' : ''} /><small>Hạn mức nợ {fmtMoney(c.credit_limit)}</small></div>}
      <Info rows={[['Đã mua', `${fmtMoney(c.billed)} · ${c.order_count} đơn`], ['Liên hệ', c.contact], ['Điện thoại', c.phone && <a href={'tel:' + c.phone.replace(/\s/g, '')}>{c.phone}</a>], ['Địa chỉ', c.address], ['Mã số thuế', c.tax_code], ['Thanh toán', c.term_days ? `Được nợ ${c.term_days} ngày` : 'Trả ngay khi giao'], ['Ghi chú', c.note]]} />
      <Tabs label="Lịch sử" value={tab} onChange={setTab} tabs={tabs} />
      <ul className="history">
        {tab === 'statement' && <>{c.statement.map((m) => <Entry key={m.number} icon={MOVE_ICONS[m.kind]} title={<><b>{MOVES[m.kind]}</b> {m.number}</>} sub={[fmtDate(m.at), m.order_number, m.note].filter(Boolean).join(' · ')}
          value={(m.amount > 0 ? '+' : '') + fmtMoney(m.amount)} tone={m.amount > 0 ? '' : 'text-green'} note={m.balance < 0 ? 'dư ' + fmtMoney(-m.balance) : 'nợ ' + fmtMoney(m.balance)} />)}
          {c.opening_receivable > 0 && <Entry icon="doc" title={<b>Nợ đầu kỳ</b>} value={fmtMoney(c.opening_receivable)} />}</>}
        {tab === 'orders' && c.orders.map((o) => <Entry key={o.id} icon="order" title={<><Link to={'/don-hang?open=' + o.id}>{o.number}</Link> <State tone={TONES[o.stage]}>{ORDER_STAGES[o.stage]}</State></>} sub={fmtDate(o.occurred_at)}
          value={fmtMoney(o.total)} note={o.outstanding > 0 && `còn ${fmtMoney(o.outstanding)}, ${o.late_days ? `trễ ${o.late_days} ngày` : 'hạn ' + fmtDay(o.due)}`} noteTone={o.late_days ? 'text-danger' : ''} />)}
        {tab === 'quotes' && c.quotes.map((o) => <Entry key={o.id} icon="quote" title={<><Link to={'/bao-gia?open=' + o.id}>{o.number}</Link> <State tone={TONES[o.stage]}>{QUOTE_STAGES[o.stage]}</State></>} sub={fmtDate(o.occurred_at)} value={fmtMoney(o.total)} />)}
      </ul>
      {((tab === 'statement' && !c.statement.length && !c.opening_receivable) || (tab === 'orders' && !c.orders.length) || (tab === 'quotes' && !c.quotes.length)) && <Empty>Chưa có phát sinh.</Empty>}
    </>}
  </Modal>
  {pay && <ReceiptForm config={config} kind={pay} customerId={id} onClose={() => setPay(null)} onSaved={(r) => { setPay(null); reload(); onChanged?.(); toast(`Đã lưu ${r.number}.`); }} />}</>;
}

const owes = (c: CustomerRow, how: string) => ({ yes: c.receivable > 0, late: c.overdue > 0, over: c.credit_limit > 0 && c.receivable > c.credit_limit, credit: c.credit + c.deposits > 0, no: c.receivable === 0 })[how];
/** The cells that can be changed in the dense table: what the form of a customer also changes, without the money. */
const CELLS = ['phone', 'contact', 'email', 'tax_code', 'address', 'note'];
function AloneCustomer({ id, config, toast }: PageProps & { id: string }) {
  const leave = useLeave(); const [editing, setEditing] = useState<CustomerRow | null>(null); const [version, setVersion] = useState(0);
  return <Beside><CustomerDetail key={version} id={id} config={config} toast={toast} onClose={() => leave('/khach-hang')} onEdit={setEditing} />
    {editing && <CustomerForm customer={editing} config={config} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion(version + 1); toast(`Đã lưu ${config.labels.customer.toLowerCase()}.`); }} />}</Beside>;
}
export default function Customers(props: PageProps) { const alone = useAlone(); return alone ? <AloneCustomer key={alone} id={alone} {...props} /> : <CustomerTable {...props} />; }
function CustomerTable({ config, toast }: PageProps) {
  const [shown, setShown] = useState(200);
  const open = useOpen('/khach-hang'); const [version, setVersion] = useState(0);
  const { data, error, reload } = useApi(customers);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ group: '', debt: '', activity: null as DateRange | null, area: '', active: '' });
  const [editing, setEditing] = useState<CustomerRow | 'new' | null>(null); const [importing, setImporting] = useState(false);
  const [from, to] = dateRange(f.activity);
  const label = config.labels.customer.toLowerCase();
  const district = (c: CustomerRow) => (c.address.split(',')[0] ?? '').trim();
  const rows = (data ?? []).filter((c) => (!f.group || c.group_id === f.group) && (!f.active || String(c.active) === f.active) && (!f.area || district(c) === f.area)
    && (!f.debt || owes(c, f.debt))
    && (!from || (c.last_activity && c.last_activity >= from)) && (!to || (c.last_activity && c.last_activity < to))
    && normalize(`${c.code} ${c.name} ${c.contact} ${c.phone} ${c.phone.replace(/\s/g, '')} ${c.tax_code}`).includes(normalize(q)));
  return <>
    <PageHead title={config.labels.customer}>{can('customers') && <button className="button" onClick={() => setImporting(true)}>Nhập từ Excel</button>}
      {can('sell') && <button className="button primary" onClick={() => setEditing('new')}>Thêm {label}</button>}</PageHead>
    <List name="l-customer" rows={data && (isDense() ? rows : rows.slice(0, shown))} error={error} onOpen={(c) => open.open(c.id)} pick={open} count={rows.length} onMore={() => setShown(shown + 300)}
      search={{ q, onQ: setQ, placeholder: 'Tìm tên, SĐT, mã, MST', values: f, onChange: setF, fields: [
      { key: 'group', label: 'Nhóm khách', type: 'select', options: config.customerGroups.map((g) => [g.id, g.label]) },
      { key: 'debt', label: 'Công nợ', type: 'segmented', options: [['yes', 'Còn nợ'], ['late', 'Quá hạn'], ['over', 'Vượt hạn mức'], ['credit', 'Trả trước'], ['no', 'Hết nợ']] },
      { key: 'activity', label: 'Giao dịch gần nhất', type: 'daterange' },
      { key: 'area', label: 'Khu vực', type: 'select', options: [...new Set((data ?? []).map(district).filter(Boolean))].sort().map((a) => [a, a]) },
      { key: 'active', label: 'Trạng thái', type: 'segmented', options: [['true', 'Đang giao dịch'], ['false', 'Ngừng']] },
    ] }}
      mini={(c) => ({ image: <i className="face" aria-hidden="true">{faceOf(c.name)}</i>, title: c.name, sub: c.phone || c.code, value: c.receivable > 0 ? fmtMoney(c.receivable) : '', note: c.overdue > 0 ? 'quá hạn' : c.receivable < 0 ? 'trả trước' : c.receivable > 0 ? 'đang nợ' : ago(c.last_activity) || 'chưa mua', tone: c.overdue > 0 ? 'late' : '' })}
      dense={{ about: (c) => c.name, may: (_, key) => can('sell') && CELLS.includes(key),
        save: async (cells) => { try { for (const id of new Set(cells.map((x) => x.row.id))) { const { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active } = await read(customerView(id)); await saveCustomer(id, { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active, ...Object.fromEntries(cells.filter((x) => x.row.id === id).map((x) => [x.key, x.text])) }); } } finally { reload(); } },
        tools: [can('sell') && { label: 'Sửa', keys: 'F2', run: (c) => setEditing(c) }, can('sell') && { label: 'Tạo đơn', keys: 'F9', run: (c) => navigate('/don-hang/moi?customer=' + c.id) }],
        columns: [{ key: 'code', title: 'Mã', width: 78, value: (c) => c.code }, { key: 'name', title: `Tên ${label}`, width: 230, value: (c) => c.name }, { key: 'phone', title: 'Điện thoại', width: 110, value: (c) => c.phone }, { key: 'address', title: 'Địa chỉ', value: (c) => c.address }, { key: 'group', title: 'Nhóm', width: 116, value: (c) => c.group },
          { key: 'count', title: 'Số đơn', width: 60, as: 'qty', sum: true, value: (c) => c.order_count }, { key: 'billed', title: 'Đã mua', width: 104, as: 'money', sum: true, value: (c) => c.billed }, { key: 'debt', title: 'Đang nợ', width: 100, as: 'money', sum: true, value: (c) => c.receivable }, { key: 'overdue', title: 'Quá hạn', width: 100, as: 'money', sum: true, value: (c) => c.overdue, tone: (c) => c.overdue > 0 && 'late' },
          { key: 'days', title: 'Trễ (ngày)', width: 86, as: 'qty', value: (c) => c.late_days }, { key: 'limit', title: 'Hạn mức nợ', width: 98, as: 'money', value: (c) => c.credit_limit }, { key: 'last', title: 'Mua gần nhất', width: 106, mid: true, value: (c) => fmtDate(c.last_activity) }, { key: 'contact', title: 'Người liên hệ', width: 140, extra: true, value: (c) => c.contact }, { key: 'email', title: 'Email', width: 170, extra: true, value: (c) => c.email }, { key: 'tax_code', title: 'Mã số thuế', width: 104, extra: true, value: (c) => c.tax_code }, { key: 'note', title: 'Ghi chú', width: 180, extra: true, value: (c) => c.note }] }}
      columns={[
        { key: 'who', title: config.labels.customer, at: 'main', cell: (c) => <Person name={c.name} sub={c.phone || c.code} tag={!c.active ? <State>Ngừng</State> : c.credit_limit > 0 && c.receivable > c.credit_limit && <State tone="red">Vượt hạn mức</State>} /> },
        { key: 'group', title: 'Nhóm', cell: (c) => <span className="quiet">{c.group}</span> },
        { key: 'last', title: 'Mua gần nhất', cell: (c) => <span className="quiet">{ago(c.last_activity) || 'Chưa mua'}</span> },
        { key: 'bought', title: 'Đã mua', num: true, cell: (c) => <Money value={c.billed} quiet /> },
        { key: 'debt', title: 'Đang nợ', num: true, at: 'end', cell: (c) => c.receivable < 0 ? <><span className="text-green">{fmtMoney(-c.receivable)}</span><small>trả trước</small></> : c.receivable || c.overdue > 0 ? <><span className="strong">{fmtMoney(c.receivable)}</span>{c.overdue > 0 && <small className="text-danger">quá hạn {fmtMoney(c.overdue)}</small>}</> : <span className="muted">Không nợ</span> },
      ]}
      foot={[`${rows.length.toLocaleString('vi-VN')} ${label}`, ['Đang nợ', fmtMoney(rows.reduce((s, c) => s + Math.max(0, c.receivable), 0))]]}
      none={{ icon: 'users', title: `Chưa có ${label} nào`, note: 'Thêm từng khách hoặc nhập danh sách đang có trong Excel.', action: can('customers') && <button className="button" onClick={() => setImporting(true)}>Nhập từ Excel</button> }} />
    {open.id && <Beside><CustomerDetail key={open.id + version} id={open.id} config={config} toast={toast} onChanged={reload} onClose={open.close} onEdit={editOver(open, setEditing)} /></Beside>}
    {importing && <Import kind="customers" config={config} onClose={() => setImporting(false)} onDone={(text) => { setImporting(false); reload(); toast(text); }} />}
    {editing && <CustomerForm customer={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion(version + 1); reload(); toast(`Đã lưu ${label}.`); }} />}
  </>;
}
