import React, { useEffect, useState } from 'react';
import { api, useApi, fmtMoney, fmtDate, fmtDay, normalize, useLocation, navigate, ORDER_STAGES, QUOTE_STAGES, PAYMENT, TONES } from '../lib.js';
import { PageHead, Modal, Field, Badge, Empty, MoneyInput, Link, FilterBar, dateRange } from '../ui.jsx';
import { ReceiptForm } from './Receipts.jsx';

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
      <Field label="Mã" hint={customer ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={set('code')} maxLength={40} /></Field>
      <Field label="Người liên hệ"><input value={form.contact} onChange={set('contact')} maxLength={120} /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={set('email')} maxLength={160} /></Field>
      <Field label="Địa chỉ" wide><input value={form.address} onChange={set('address')} maxLength={300} /></Field>
      <Field label="Mã số thuế"><input value={form.tax_code} onChange={set('tax_code')} maxLength={40} /></Field>
      <Field label="Số ngày được nợ" hint="0 là thanh toán ngay khi giao"><input type="number" min="0" max="3650" value={form.term_days} onChange={set('term_days')} /></Field>
      <Field label="Hạn mức nợ" hint="Bỏ trống là không giới hạn"><MoneyInput value={form.credit_limit} onChange={set('credit_limit')} /></Field>
      <Field label="Nợ đầu kỳ" hint="Số khách đang nợ trước khi dùng phần mềm"><MoneyInput value={form.opening_receivable} onChange={set('opening_receivable')} /></Field>
      <Field label="Ghi chú" wide><textarea rows={2} value={form.note} onChange={set('note')} maxLength={1000} /></Field>
      {customer && <label className="check wide"><input type="checkbox" checked={form.active} onChange={set('active')} /> Đang giao dịch</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

const MOVES = { delivery: 'Giao hàng', collect: 'Thu tiền', refund: 'Hoàn tiền' };
export function CustomerDetail({ id, config, onClose, onEdit, onChanged, toast }) {
  const { data: c, error, reload } = useApi('/api/customers/' + id);
  const [tab, setTab] = useState('statement');
  const [pay, setPay] = useState(null);
  const tabs = [['statement', 'Sổ công nợ'], ['orders', config.labels.order], ['quotes', config.labels.quote]];
  return <><Modal wide title={c ? `${c.code} · ${c.name}` : 'Đang tải…'} onClose={onClose}
    footer={c && <>{onEdit && <button className="button" onClick={() => onEdit(c)}>Sửa thông tin</button>}
      {c.credit > 0 && <button className="button" onClick={() => setPay('refund')}>Hoàn tiền</button>}
      <button className="button" onClick={() => setPay('collect')}>Thu tiền</button>
      <button className="button primary" onClick={() => navigate('/don-hang/moi?customer=' + c.id)}>Tạo đơn</button></>}>
    {error && <p className="form-error">{error}</p>}
    {c && <>
      <div className="stats small">
        <div className="stat"><span>{c.receivable < 0 ? 'Khách trả trước' : 'Đang nợ'}</span><strong className={c.receivable > 0 ? 'text-danger' : ''}>{fmtMoney(Math.abs(c.receivable))}</strong></div>
        <div className="stat"><span>Quá hạn</span><strong className={c.overdue ? 'text-danger' : ''}>{fmtMoney(c.overdue)}</strong>{c.late_days > 0 && <small>lâu nhất {c.late_days} ngày</small>}</div>
        <div className="stat"><span>Đã mua</span><strong>{fmtMoney(c.billed)}</strong><small>{c.order_count} đơn</small></div>
        <div className="stat"><span>Hạn mức nợ</span><strong>{c.credit_limit ? fmtMoney(c.credit_limit) : 'Không giới hạn'}</strong></div>
      </div>
      <dl className="facts">
        <div><dt>Nhóm</dt><dd>{c.group || '—'}</dd></div><div><dt>Liên hệ</dt><dd>{c.contact || '—'}</dd></div>
        <div><dt>Điện thoại</dt><dd>{c.phone ? <a href={'tel:' + c.phone.replace(/\s/g, '')}>{c.phone}</a> : '—'}</dd></div>
        <div><dt>Được nợ</dt><dd>{c.term_days ? c.term_days + ' ngày' : 'Trả ngay'}</dd></div>
        <div><dt>Mã số thuế</dt><dd>{c.tax_code || '—'}</dd></div><div><dt>Địa chỉ</dt><dd>{c.address || '—'}</dd></div>
        {c.note && <div className="wide"><dt>Ghi chú</dt><dd>{c.note}</dd></div>}
      </dl>
      <div className="segmented" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="table-wrap"><table className="table compact">
        {tab === 'statement' && <><thead><tr><th>Ngày</th><th>Chứng từ</th><th>Nội dung</th><th className="num">Phát sinh</th><th className="num">Dư nợ</th></tr></thead>
          <tbody>{c.statement.map((m) => <tr key={m.number}><td>{fmtDate(m.at)}</td><td><b>{m.number}</b></td>
            <td>{MOVES[m.kind]}{m.order_number && <> {m.order_number}</>} {m.note && <span className="muted">{m.note}</span>}</td>
            <td className={'num ' + (m.amount > 0 ? 'text-danger' : 'text-green')}>{m.amount > 0 ? '+' : ''}{fmtMoney(m.amount)}</td><td className="num">{fmtMoney(m.balance)}</td></tr>)}
            {c.opening_receivable > 0 && <tr><td /><td /><td>Nợ đầu kỳ</td><td /><td className="num">{fmtMoney(c.opening_receivable)}</td></tr>}</tbody></>}
        {tab === 'orders' && <><thead><tr><th>Số đơn</th><th>Ngày</th><th className="num">Tổng</th><th className="num">Còn nợ</th><th>Hạn trả</th><th>Trạng thái</th></tr></thead>
          <tbody>{c.orders.map((o) => <tr key={o.id}><td><Link to={'/don-hang?open=' + o.id}>{o.number}</Link></td><td>{fmtDate(o.occurred_at)}</td><td className="num">{fmtMoney(o.total)}</td>
            <td className="num">{fmtMoney(o.outstanding)}</td><td>{o.outstanding > 0 && fmtDay(o.due)} {o.late_days > 0 && <Badge tone="red">trễ {o.late_days} ngày</Badge>}</td>
            <td><Badge tone={TONES[o.stage]}>{ORDER_STAGES[o.stage]}</Badge>{o.payment && <Badge tone={TONES[o.payment]}>{PAYMENT[o.payment]}</Badge>}</td></tr>)}</tbody></>}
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
  const openId = new URLSearchParams(useLocation().split('?')[1]).get('open');
  const { data, error, reload } = useApi('/api/customers');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ group: '', debt: '', activity: null, area: '', active: '' });
  const [editing, setEditing] = useState(null); const [viewing, setViewing] = useState(openId);
  useEffect(() => setViewing(openId), [openId]);
  const [from, to] = dateRange(f.activity);
  const label = config.labels.customer.toLowerCase();
  const district = (c) => c.address.split(',')[0].trim();
  const rows = (data ?? []).filter((c) => (!f.group || c.group_id === f.group) && (!f.active || String(c.active) === f.active) && (!f.area || district(c) === f.area)
    && (!f.debt || { yes: c.receivable > 0, late: c.overdue > 0, over: c.credit_limit > 0 && c.receivable > c.credit_limit, credit: c.credit + c.deposits > 0, no: c.receivable === 0 }[f.debt])
    && (!from || (c.last_activity && c.last_activity >= from)) && (!to || (c.last_activity && c.last_activity < to))
    && normalize(`${c.code} ${c.name} ${c.contact} ${c.phone} ${c.phone.replace(/\s/g, '')} ${c.tax_code}`).includes(normalize(q)));
  return <>
    <PageHead title={config.labels.customer} sub={data ? `${rows.length} ${label} · đang nợ ${fmtMoney(rows.reduce((s, c) => s + Math.max(0, c.receivable), 0))} ${config.currency.symbol}` : ''}>
      <button className="button primary" onClick={() => setEditing('new')}>+ Thêm {label}</button></PageHead>
    <FilterBar q={q} onQ={setQ} placeholder="Tìm theo mã, tên, SĐT, MST" values={f} onChange={setF} fields={[
      { key: 'group', label: 'Nhóm khách', type: 'select', options: config.customerGroups.map((g) => [g.id, g.label]) },
      { key: 'debt', label: 'Công nợ', type: 'segmented', options: [['yes', 'Còn nợ'], ['late', 'Quá hạn'], ['over', 'Vượt hạn mức'], ['credit', 'Trả trước'], ['no', 'Hết nợ']] },
      { key: 'activity', label: 'Giao dịch gần nhất', type: 'daterange' },
      { key: 'area', label: 'Khu vực', type: 'select', options: [...new Set((data ?? []).map(district).filter(Boolean))].sort().map((a) => [a, a]) },
      { key: 'active', label: 'Trạng thái', type: 'segmented', options: [['true', 'Đang giao dịch'], ['false', 'Ngừng']] },
    ]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table">
      <thead><tr><th>Mã</th><th>Tên</th><th>Điện thoại</th><th>Nhóm</th><th className="num">Đã mua</th><th className="num">Đang nợ</th><th className="num">Quá hạn</th><th>Gần nhất</th></tr></thead>
      <tbody>{rows.map((c) => <tr key={c.id} className="clickable" onClick={() => setViewing(c.id)}>
        <td><b>{c.code}</b></td><td>{c.name} {!c.active && <Badge>Ngừng</Badge>}{c.credit_limit > 0 && c.receivable > c.credit_limit && <Badge tone="red">Vượt hạn mức</Badge>}</td><td>{c.phone}</td><td>{c.group}</td>
        <td className="num">{fmtMoney(c.billed)}</td><td className="num">{fmtMoney(c.receivable)}</td><td className={'num ' + (c.overdue ? 'text-danger' : 'muted')}>{fmtMoney(c.overdue)}</td><td>{fmtDate(c.last_activity)}</td>
      </tr>)}</tbody></table>{data && !rows.length && <Empty>Không có {label} phù hợp.</Empty>}</div>
    {viewing && <CustomerDetail id={viewing} config={config} toast={toast} onChanged={reload} onClose={() => { setViewing(null); if (openId) navigate('/khach-hang'); }} onEdit={(c) => { setViewing(null); setEditing(c); }} />}
    {editing && <CustomerForm customer={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); toast(`Đã lưu ${label}.`); }} />}
  </>;
}
