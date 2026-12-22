import React, { useEffect, useState } from 'react';
import { api, can, useApi, fmtMoney, fmtDate, fmtDay, normalize, useLocation, navigate, ORDER_STAGES, QUOTE_STAGES, TONES } from '../lib.js';
import { PageHead, Modal, Field, Badge, Empty, MoneyInput, Link, Meter, Tabs, dateRange } from '../ui.jsx';
import { List, Person, State, Money, ago } from '../list.jsx';
import { ReceiptForm } from './Receipts.jsx';
import Import from './Import.jsx';

export function CustomerForm({ customer, config, onClose, onSaved }) {
  const [form, setForm] = useState(customer ?? { code: '', name: '', contact: '', phone: '', email: '', tax_code: '', address: '', group_id: config.customerGroups[0]?.id ?? '', note: '',
    opening_receivable: 0, credit_limit: 0, term_days: config.defaultTermDays ?? 0, active: true });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  async function save(e) {
    e.preventDefault(); e.stopPropagation(); setError('');
    const { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active } = form;
    try {
      const out = await api('/api/customers' + (customer ? '/' + customer.id : ''), customer ? 'PUT' : 'POST', { code, name, contact, phone, email, tax_code, address, group_id, note, opening_receivable, credit_limit, term_days, active });
      onSaved(out.id);
    } catch (err) { setError(err.message); }
  }
  return <Modal title={(customer ? 'Sửa ' : 'Thêm ') + config.labels.customer.toLowerCase()} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="customer-form">Lưu</button></>}>
    <form id="customer-form" className="form-grid" onSubmit={save}>
      <Field label="Tên"><input value={form.name} onChange={set('name')} required maxLength={200} autoFocus /></Field>
      <Field label="Điện thoại"><input value={form.phone} onChange={set('phone')} maxLength={60} inputMode="tel" /></Field>
      <Field label="Nhóm khách" hint={(() => { const g = config.customerGroups.find((x) => x.id === form.group_id); return g?.discount ? `Tự chiết khấu ${g.discount}% khi lên đơn` : ''; })()}>
        <select value={form.group_id} onChange={set('group_id')}><option value="">Không phân nhóm</option>{config.customerGroups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></Field>
      <Field label="Địa chỉ"><input value={form.address} onChange={set('address')} maxLength={300} /></Field>
      <Field label="Số ngày được nợ" hint="0 là thanh toán ngay khi giao"><input type="number" min="0" max="3650" value={form.term_days} onChange={set('term_days')} /></Field>
      <Field label="Hạn mức nợ" hint="Bỏ trống là không giới hạn"><MoneyInput value={form.credit_limit} onChange={set('credit_limit')} /></Field>
      <details className="wide more-fields" open={Boolean(customer)}><summary>Thông tin thêm</summary><div className="form-grid">
      <Field label="Mã" hint={customer ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={set('code')} maxLength={40} /></Field>
      <Field label="Người liên hệ"><input value={form.contact} onChange={set('contact')} maxLength={120} /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={set('email')} maxLength={160} /></Field>
      <Field label="Mã số thuế"><input value={form.tax_code} onChange={set('tax_code')} maxLength={40} /></Field>
      <Field label="Nợ đầu kỳ" hint="Số khách đang nợ trước khi dùng phần mềm"><MoneyInput value={form.opening_receivable} onChange={set('opening_receivable')} /></Field>
      <Field label="Ghi chú" wide><textarea rows={2} value={form.note} onChange={set('note')} maxLength={1000} /></Field></div></details>
      {customer && <label className="check wide"><input type="checkbox" checked={form.active} onChange={set('active')} /> Đang giao dịch</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

const MOVES = { delivery: 'Giao hàng', collect: 'Thu tiền', refund: 'Hoàn tiền', return: 'Trả hàng' };
export function CustomerDetail({ id, config, onClose, onEdit, onChanged, toast }) {
  const { data: c, error, reload } = useApi('/api/customers/' + id);
  const [tab, setTab] = useState('statement');
  const [pay, setPay] = useState(null);
  const tabs = [['statement', 'Sổ công nợ'], ['orders', config.labels.order], ['quotes', config.labels.quote]];
  return <><Modal sheet title={c ? `${c.code} · ${c.name}` : 'Đang tải…'} onClose={onClose}
    footer={c && <>{onEdit && <button className="button" onClick={() => onEdit(c)}>Sửa thông tin</button>}
      {c.credit > 0 && <button className="button" onClick={() => setPay('refund')}>Hoàn tiền</button>}
      <button className="button" onClick={() => setPay('collect')}>Thu tiền</button>
      <button className="button primary" onClick={() => navigate('/don-hang/moi?customer=' + c.id)}>Tạo đơn</button></>}>
    {error && <p className="form-error">{error}</p>}
    {c && <>
      <div className="sheet-hero"><div><span className="muted">{c.receivable < 0 ? 'Khách trả trước' : 'Đang nợ'}</span><strong>{fmtMoney(Math.abs(c.receivable))}<small> {config.currency.symbol}</small></strong>
        {c.overdue > 0 && <span className="text-danger">Quá hạn {fmtMoney(c.overdue)}, lâu nhất {c.late_days} ngày</span>}</div>{c.group && <Badge>{c.group}</Badge>}</div>
      {c.credit_limit > 0 && <div className="limit"><Meter value={Math.max(0, Math.min(100, Math.round(c.receivable / c.credit_limit * 100)))} tone={c.receivable > c.credit_limit ? 'late' : ''} /><small>Hạn mức nợ {fmtMoney(c.credit_limit)}</small></div>}
      <dl className="info">{[['Đã mua', `${fmtMoney(c.billed)} · ${c.order_count} đơn`], ['Liên hệ', c.contact], ['Điện thoại', c.phone && <a href={'tel:' + c.phone.replace(/\s/g, '')}>{c.phone}</a>], ['Địa chỉ', c.address], ['Mã số thuế', c.tax_code], ['Thanh toán', c.term_days ? `Được nợ ${c.term_days} ngày` : 'Trả ngay khi giao'], ['Ghi chú', c.note]]
        .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <Tabs label="Lịch sử" value={tab} onChange={setTab} tabs={tabs} />
      <div className="table-wrap"><table className="table compact">
        {tab === 'statement' && <><thead><tr><th>Chứng từ</th><th className="num">Phát sinh</th><th className="num">Dư nợ</th></tr></thead>
          <tbody>{c.statement.map((m) => <tr key={m.number}><td><b>{MOVES[m.kind]}</b> {m.number}<small>{fmtDate(m.at)}{m.order_number && ' · ' + m.order_number}{m.note && ' · ' + m.note}</small></td>
            <td className={'num ' + (m.amount > 0 ? '' : 'text-green')}>{m.amount > 0 ? '+' : ''}{fmtMoney(m.amount)}</td><td className="num">{fmtMoney(m.balance)}</td></tr>)}
            {c.opening_receivable > 0 && <tr><td>Nợ đầu kỳ</td><td /><td className="num">{fmtMoney(c.opening_receivable)}</td></tr>}</tbody></>}
        {tab === 'orders' && <><thead><tr><th>Đơn</th><th>Trạng thái</th><th className="num">Tổng</th></tr></thead>
          <tbody>{c.orders.map((o) => <tr key={o.id}><td><Link to={'/don-hang?open=' + o.id}>{o.number}</Link><small>{fmtDate(o.occurred_at)}</small></td><td><Badge tone={TONES[o.stage]}>{ORDER_STAGES[o.stage]}</Badge></td>
            <td className="num">{fmtMoney(o.total)}{o.outstanding > 0 && <small className={o.late_days ? 'text-danger' : ''}>còn {fmtMoney(o.outstanding)}, {o.late_days ? `trễ ${o.late_days} ngày` : 'hạn ' + fmtDay(o.due)}</small>}</td></tr>)}</tbody></>}
        {tab === 'quotes' && <><thead><tr><th>Số báo giá</th><th>Ngày</th><th className="num">Tổng</th><th>Trạng thái</th></tr></thead>
          <tbody>{c.quotes.map((o) => <tr key={o.id}><td><Link to={'/bao-gia?open=' + o.id}>{o.number}</Link></td><td>{fmtDate(o.occurred_at)}</td><td className="num">{fmtMoney(o.total)}</td>
            <td><Badge tone={TONES[o.stage]}>{QUOTE_STAGES[o.stage]}</Badge></td></tr>)}</tbody></>}
      </table></div>
      {((tab === 'statement' && !c.statement.length && !c.opening_receivable) || (tab === 'orders' && !c.orders.length) || (tab === 'quotes' && !c.quotes.length)) && <Empty>Chưa có phát sinh.</Empty>}
    </>}
  </Modal>
  {pay && <ReceiptForm config={config} kind={pay} customerId={id} onClose={() => setPay(null)} onSaved={(r) => { setPay(null); reload(); onChanged?.(); toast(`Đã lưu ${r.number}.`); }} />}</>;
}

export default function Customers({ config, toast }) {
  const [shown, setShown] = useState(200);
  const openId = new URLSearchParams(useLocation().split('?')[1]).get('open');
  const { data, error, reload } = useApi('/api/customers');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ group: '', debt: '', activity: null, area: '', active: '' });
  const [editing, setEditing] = useState(null); const [viewing, setViewing] = useState(openId); const [importing, setImporting] = useState(false);
  useEffect(() => setViewing(openId), [openId]);
  const [from, to] = dateRange(f.activity);
  const label = config.labels.customer.toLowerCase();
  const district = (c) => c.address.split(',')[0].trim();
  const rows = (data ?? []).filter((c) => (!f.group || c.group_id === f.group) && (!f.active || String(c.active) === f.active) && (!f.area || district(c) === f.area)
    && (!f.debt || { yes: c.receivable > 0, late: c.overdue > 0, over: c.credit_limit > 0 && c.receivable > c.credit_limit, credit: c.credit + c.deposits > 0, no: c.receivable === 0 }[f.debt])
    && (!from || (c.last_activity && c.last_activity >= from)) && (!to || (c.last_activity && c.last_activity < to))
    && normalize(`${c.code} ${c.name} ${c.contact} ${c.phone} ${c.phone.replace(/\s/g, '')} ${c.tax_code}`).includes(normalize(q)));
  return <>
    <PageHead title={config.labels.customer}>{can('customers') && <button className="button" onClick={() => setImporting(true)}>Nhập từ Excel</button>}
      {can('sell') && <button className="button primary" onClick={() => setEditing('new')}>Thêm {label}</button>}</PageHead>
    <List name="l-customer" rows={data && rows.slice(0, shown)} error={error} onOpen={(c) => setViewing(c.id)} count={rows.length} onMore={() => setShown(shown + 300)}
      search={{ q, onQ: setQ, placeholder: 'Tìm tên, SĐT, mã, MST', values: f, onChange: setF, fields: [
      { key: 'group', label: 'Nhóm khách', type: 'select', options: config.customerGroups.map((g) => [g.id, g.label]) },
      { key: 'debt', label: 'Công nợ', type: 'segmented', options: [['yes', 'Còn nợ'], ['late', 'Quá hạn'], ['over', 'Vượt hạn mức'], ['credit', 'Trả trước'], ['no', 'Hết nợ']] },
      { key: 'activity', label: 'Giao dịch gần nhất', type: 'daterange' },
      { key: 'area', label: 'Khu vực', type: 'select', options: [...new Set((data ?? []).map(district).filter(Boolean))].sort().map((a) => [a, a]) },
      { key: 'active', label: 'Trạng thái', type: 'segmented', options: [['true', 'Đang giao dịch'], ['false', 'Ngừng']] },
    ] }}
      columns={[
        { key: 'who', title: config.labels.customer, at: 'main', cell: (c) => <Person name={c.name} sub={c.phone || c.code} tag={!c.active ? <State>Ngừng</State> : c.credit_limit > 0 && c.receivable > c.credit_limit && <State tone="red">Vượt hạn mức</State>} /> },
        { key: 'group', title: 'Nhóm', cell: (c) => <span className="quiet">{c.group}</span> },
        { key: 'last', title: 'Mua gần nhất', cell: (c) => <span className="quiet">{ago(c.last_activity) || 'Chưa mua'}</span> },
        { key: 'bought', title: 'Đã mua', num: true, cell: (c) => <Money value={c.billed} quiet /> },
        { key: 'debt', title: 'Đang nợ', num: true, at: 'end', cell: (c) => c.receivable < 0 ? <><span className="text-green">{fmtMoney(-c.receivable)}</span><small>trả trước</small></> : c.receivable || c.overdue > 0 ? <><span className="strong">{fmtMoney(c.receivable)}</span>{c.overdue > 0 && <small className="text-danger">quá hạn {fmtMoney(c.overdue)}</small>}</> : <span className="muted">Không nợ</span> },
      ]}
      foot={[`${rows.length.toLocaleString('vi-VN')} ${label}`, ['Đang nợ', fmtMoney(rows.reduce((s, c) => s + Math.max(0, c.receivable), 0))]]}
      none={{ icon: 'users', title: `Chưa có ${label} nào`, note: 'Thêm từng khách hoặc nhập danh sách đang có trong Excel.', action: can('customers') && <button className="button" onClick={() => setImporting(true)}>Nhập từ Excel</button> }} />
    {viewing && <CustomerDetail id={viewing} config={config} toast={toast} onChanged={reload} onClose={() => { setViewing(null); if (openId) navigate('/khach-hang'); }} onEdit={(c) => { setViewing(null); setEditing(c); }} />}
    {importing && <Import kind="customers" config={config} onClose={() => setImporting(false)} onDone={(text) => { setImporting(false); reload(); toast(text); }} />}
    {editing && <CustomerForm customer={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); toast(`Đã lưu ${label}.`); }} />}
  </>;
}
