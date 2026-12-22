import React, { useState } from 'react';
import { api, can, useApi, fmtQty, fmtDay, normalize, bookPrice } from '../lib.js';
import { PageHead, Modal, Field, MoneyInput } from '../ui.jsx';
import { List, Product, Money } from '../list.jsx';
import { Icon } from '../icons.jsx';

const percentText = (p) => p ? `${p > 0 ? 'tăng' : 'giảm'} ${fmtQty(Math.abs(p))}% so với giá bán` : 'bằng giá bán';

function BookForm({ book, config, customers, onClose, onSaved }) {
  const [form, setForm] = useState(book ?? { name: '', percent: 0, groups: [], customers: [], starts: '', ends: '', active: true }); const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v })); const toggle = (k, id) => set(k, form[k].includes(id) ? form[k].filter((x) => x !== id) : [...form[k], id]);
  async function save(e) {
    e.preventDefault(); setError(''); const { name, percent, groups, customers: list, starts, ends, active } = form;
    try { onSaved((await api('/api/price-books' + (book ? '/' + book.id : ''), book ? 'PUT' : 'POST', { name, percent: Number(percent) || 0, groups, customers: list, starts, ends, active })).id); } catch (x) { setError(x.message); }
  }
  return <Modal title={book ? 'Sửa bảng giá' : 'Thêm bảng giá'} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="book-form">Lưu</button></>}>
    <form id="book-form" className="form-grid" onSubmit={save}>
      <Field label="Tên bảng giá"><input value={form.name} onChange={(e) => set('name', e.target.value)} required autoFocus maxLength={120} /></Field>
      <Field label="Tăng giảm so với giá bán (%)" hint="Số âm là giảm. Từng mặt hàng có thể đặt giá riêng."><input type="number" step="0.1" min="-100" max="1000" value={form.percent} onChange={(e) => set('percent', e.target.value)} /></Field>
      <div className="field wide"><span>Tự áp dụng cho nhóm khách</span><div className="pills">{config.customerGroups.map((g) => <button type="button" key={g.id} aria-pressed={form.groups.includes(g.id)} onClick={() => toggle('groups', g.id)}>{g.label}</button>)}</div></div>
      <div className="field wide"><span>Tự áp dụng cho khách riêng (ưu tiên hơn nhóm)</span><div className="pills scroll">{customers.filter((c) => c.active && c.code !== config.walkInCustomer).map((c) => <button type="button" key={c.id} aria-pressed={form.customers.includes(c.id)} onClick={() => toggle('customers', c.id)}>{c.name}</button>)}</div></div>
      <Field label="Từ ngày"><input type="date" value={form.starts} onChange={(e) => set('starts', e.target.value)} /></Field><Field label="Đến ngày"><input type="date" value={form.ends} onChange={(e) => set('ends', e.target.value)} /></Field>
      <label className="check wide"><input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} />Đang sử dụng</label>
      {error && <p className="form-error wide" role="alert">{error}</p>}</form></Modal>;
}

export default function PriceBooks({ config, toast }) {
  const [shown, setShown] = useState(200);
  const { data: books, reload } = useApi('/api/price-books'); const { data: items, error } = useApi('/api/items'); const { data: customers } = useApi('/api/customers');
  const [chosen, setChosen] = useState(''); const [editing, setEditing] = useState(null); const [q, setQ] = useState(''); const [f, setF] = useState({ category: '', own: '' }); const [draft, setDraft] = useState(null); const [busy, setBusy] = useState(false);
  const book = books?.find((b) => b.id === chosen) ?? books?.[0]; const prices = draft ?? book?.prices ?? {};
  const pickBook = (id) => { if (draft && !window.confirm('Bỏ các giá vừa sửa?')) return; setDraft(null); setChosen(id); };
  const auto = (i) => bookPrice(i, { ...book, prices: {} }, config.priceRounding);
  const rows = (items ?? []).filter((i) => i.active && (!f.category || i.category === f.category) && (!f.own || (f.own === 'yes') === (prices[i.id] !== undefined)) && normalize(`${i.code} ${i.name}`).includes(normalize(q)));
  const setPrice = (id, v) => setDraft(() => { const next = { ...prices }; if (v === null) delete next[id]; else next[id] = v; return next; });
  async function save() { setBusy(true); try { await api('/api/price-books/' + book.id, 'PUT', { ...book, prices }); setDraft(null); reload(); toast('Đã lưu bảng giá.'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } }
  async function remove() { if (!window.confirm(`Xóa bảng giá "${book.name}"? Đơn đã bán không đổi.`)) return; await api('/api/price-books/' + book.id, 'DELETE'); setChosen(''); setDraft(null); reload(); toast('Đã xóa bảng giá.'); }
  const who = book && [...book.groups.map((g) => config.customerGroups.find((x) => x.id === g)?.label), ...book.customers.map((c) => customers?.find((x) => x.id === c)?.name)].filter(Boolean).join(', ');
  return <>
    <PageHead title={config.labels.priceBook}><button className="button primary" onClick={() => setEditing('new')}>Thêm bảng giá</button></PageHead>
    <List name="l-price" rows={!books ? undefined : !book ? [] : items && rows.slice(0, shown)} error={error} count={book ? rows.length : 0} onMore={() => setShown(shown + 300)}
      head={book && <><nav className="book-tabs" aria-label="Các bảng giá">{books.map((b) => <button key={b.id} type="button" aria-pressed={b.id === book.id} onClick={() => pickBook(b.id)}><b>{b.name}</b><small>{!b.running ? (b.active ? 'Ngoài thời gian' : 'Tạm ngừng') : percentText(b.percent)}</small></button>)}</nav>
        <div className="book-about"><p>{[who ? 'Tự áp dụng cho ' + who : 'Chọn tay ở trang bán hàng', (book.starts || book.ends) && `hiệu lực ${fmtDay(book.starts) || '…'} đến ${fmtDay(book.ends) || '…'}`].filter(Boolean).join(', ')}.</p><button type="button" className="linkish" onClick={() => setEditing(book)}>Sửa điều kiện</button><button type="button" className="icon-btn" aria-label="Xóa bảng giá" onClick={remove}><Icon name="trash" size={18} /></button></div></>}
      search={book && { q, onQ: setQ, placeholder: 'Tìm tên, mã hàng', values: f, onChange: setF, fields: [{ key: 'own', label: 'Giá riêng', type: 'segmented', options: [['yes', 'Đã đặt giá riêng'], ['no', 'Theo tỷ lệ']] }, { key: 'category', label: 'Nhóm hàng', type: 'select', options: [...new Set((items ?? []).map((i) => i.category).filter(Boolean))].map((c) => [c, c]) }] }}
      columns={[
        { key: 'item', title: config.labels.item, at: 'main', cell: (i) => <Product item={i} config={config} sub={i.code} /> },
        can('cost') && { key: 'cost', title: 'Giá vốn', num: true, cell: (i) => <Money value={i.cost} quiet /> },
        { key: 'price', title: 'Giá bán', num: true, at: 'sub', cell: (i) => <Money value={i.price} quiet /> },
        { key: 'own', title: 'Giá trong bảng', num: true, at: 'end', width: 210, cell: (i) => { const own = prices[i.id]; const price = own ?? auto(i); return <><div className="price-cell">{own !== undefined && <button className="icon-btn" aria-label={'Bỏ giá riêng ' + i.name} title="Quay về theo tỷ lệ" onClick={() => setPrice(i.id, null)}><Icon name="undo" size={16} /></button>}<MoneyInput className={'num-input wide' + (own !== undefined ? ' own' : '')} value={price} aria-label={'Giá ' + i.name} onChange={(v) => setPrice(i.id, v)} /></div>{price < i.cost && <small className="text-danger">thấp hơn giá vốn</small>}</>; } },
      ]}
      foot={[`${rows.length.toLocaleString('vi-VN')} mã`, Object.keys(prices).length > 0 && ['Đặt giá riêng', `${Object.keys(prices).length} mã`]]}
      none={{ icon: 'box', title: 'Chưa có bảng giá', note: 'Mọi khách đang mua theo giá bán của từng mặt hàng. Tạo bảng giá để giảm theo nhóm khách, khách riêng hoặc theo đợt.', action: <button className="button primary" onClick={() => setEditing('new')}>Thêm bảng giá</button> }} />
    {draft && <div className="save-bar card"><span>Giá vừa sửa chưa được lưu.</span><button className="button" onClick={() => setDraft(null)}>Bỏ thay đổi</button><button className="button primary" disabled={busy} onClick={save}>Lưu bảng giá</button></div>}
    {editing && <BookForm book={editing === 'new' ? null : editing} config={config} customers={customers ?? []} onClose={() => setEditing(null)} onSaved={(id) => { setEditing(null); setChosen(id); reload(); toast('Đã lưu bảng giá.'); }} />}
  </>;
}
