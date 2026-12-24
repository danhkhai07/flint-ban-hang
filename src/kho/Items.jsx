import React, { useEffect, useMemo, useState } from 'react';
import { api, can, useApi, fmtMoney, fmtQty, fmtDateTime, normalize, DOC_TYPES, qtyStep, useLocation, downloadCsv } from '../lib.js';
import { PageHead, Modal, Field, Empty, MoneyInput, Link, Photo } from '../ui.jsx';
import { List, Product, State, Money, Entry, Info } from '../list.jsx';
import Import from '../pages/Import.jsx';

// Shrinks a chosen photo in the browser, so the database only keeps a small picture.
async function shrink(file, size = 360) {
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('Không đọc được ảnh này.'); });
  const side = Math.min(bitmap.width, bitmap.height); const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }); const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', .82);
}

export function ItemDetail({ id, config, onClose, onEdit }) {
  const { data, error } = useApi('/api/items/' + id);
  const reasons = Object.fromEntries(config.issueReasons.map((r) => [r.id, r.label]));
  return <Modal sheet title={data?.code ?? 'Đang tải…'} onClose={onClose}
    footer={onEdit && data && <button className="button primary" onClick={() => onEdit(data)}>Sửa thông tin</button>}>
    {error && <p className="form-error">{error}</p>}
    {data && <>
      <div className="item-hero"><Photo item={data} config={config} /><div><h3>{data.name}</h3><strong>{fmtMoney(data.price)}<small> {config.currency.symbol}/{data.unit}</small></strong>
        {!data.active ? <State>Ngừng bán</State> : data.on_hand <= 0 ? <State tone="red">Hết hàng</State> : data.on_hand <= data.min_stock ? <State tone="amber">Dưới mức {fmtQty(data.min_stock)}</State> : <State tone="green">Còn hàng</State>}</div></div>
      <dl className="stock-by">{data.balances.map((b) => <div key={b.warehouse_id}><dt>{b.name}</dt><dd>{fmtQty(b.qty)}</dd></div>)}<div className="all"><dt>Tổng tồn</dt><dd>{fmtQty(data.on_hand)} <small>{data.unit}</small></dd></div></dl>
      <Info rows={[['Nhóm', data.category], ['Giá vốn', can('cost') && fmtMoney(data.cost)], ['Định mức tồn', data.min_stock > 0 && fmtQty(data.min_stock)], ['Mã vạch', data.barcode], ...config.itemFields.map((f) => [f.label, data.fields[f.id]]), ['Ghi chú', data.note]]} />
      <h3>Thẻ kho</h3>
      {data.ledger.length ? <ul className="history">{data.ledger.map((l) => { const name = l.reversal ? 'Hủy phiếu' : l.return_id ? 'Khách trả hàng' : l.type === 'issue' ? reasons[l.reason] : DOC_TYPES[l.type]?.short;
        return <Entry key={l.id} icon={l.delta > 0 ? 'plus' : 'minus'} title={l.return_id ? <Link to={'/tra-hang?open=' + l.return_id}>{name} {l.number}</Link> : l.number ? <Link to={DOC_TYPES[l.type].path + '?open=' + l.document_id}>{name} {l.number}</Link> : name ?? '—'}
          sub={[fmtDateTime(l.occurred_at), l.warehouse_name, can('cost') && 'vốn ' + fmtMoney(l.unit_cost)].filter(Boolean).join(' · ')} value={(l.delta > 0 ? '+' : '') + fmtQty(l.delta)} tone={l.delta > 0 ? 'text-green' : ''} note={'còn ' + fmtQty(l.balance_after)} />; })}</ul> : <Empty>Chưa có phát sinh.</Empty>}
    </>}
  </Modal>;
}

export function ItemForm({ item, config, onClose, onSaved }) {
  const { data: categories } = useApi('/api/categories');
  const [form, setForm] = useState(() => item ? { ...item, category: item.category ?? '' }
    : { code: '', name: '', unit: config.units[0], category: '', barcode: '', cost: 0, price: 0, min_stock: 0, note: '', fields: {}, active: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  async function save(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const { image, ...data } = form; const { id } = await api('/api/items' + (item ? '/' + item.id : ''), item ? 'PUT' : 'POST', data);
      if ((image ?? '') !== (item?.image ?? '')) await api(`/api/items/${id}/image`, 'PUT', { data: image ?? '' });
      onSaved();
    }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={item ? 'Sửa ' + config.labels.itemShort : 'Thêm ' + config.labels.item.toLowerCase()} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="item-form" disabled={busy}>Lưu</button></>}>
    <form id="item-form" className="form-grid" onSubmit={save}>
      <div className="wide image-field"><Photo item={form} config={config} /><div><label className="button">{form.image ? 'Đổi ảnh' : 'Chọn ảnh'}<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; try { const image = await shrink(file); setForm((f) => ({ ...f, image })); setError(''); } catch (x) { setError(x.message); } }} /></label>
        {form.image && <button type="button" className="linkish" onClick={() => setForm((f) => ({ ...f, image: '' }))}>Bỏ ảnh</button>}<small className="muted">Ảnh được cắt vuông và thu nhỏ trước khi lưu.</small></div></div>
      <Field label="Mã" hint={item ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={set('code')} maxLength={40} /></Field>
      <Field label="Tên"><input value={form.name} onChange={set('name')} required maxLength={200} autoFocus /></Field>
      <Field label="Nhóm"><input list="category-list" value={form.category} onChange={set('category')} maxLength={80} />
        <datalist id="category-list">{categories?.map((c) => <option key={c} value={c} />)}</datalist></Field>
      <Field label="Đơn vị tính"><input list="unit-list" value={form.unit} onChange={set('unit')} required maxLength={30} />
        <datalist id="unit-list">{config.units.map((u) => <option key={u} value={u} />)}</datalist></Field>
      {!item && <Field label="Giá vốn ban đầu" hint="Tự cập nhật bình quân khi nhập hàng"><MoneyInput value={form.cost} onChange={set('cost')} /></Field>}
      <Field label="Giá bán"><MoneyInput value={form.price} onChange={set('price')} /></Field>
      <Field label="Định mức tồn tối thiểu"><input type="number" min="0" step={qtyStep()} value={form.min_stock} onChange={set('min_stock')} /></Field>
      <Field label="Mã vạch"><input value={form.barcode} onChange={set('barcode')} maxLength={60} /></Field>
      {config.itemFields.map((f) => <Field key={f.id} label={f.label}>
        <input value={form.fields?.[f.id] ?? ''} maxLength={200} onChange={(e) => setForm((cur) => ({ ...cur, fields: { ...cur.fields, [f.id]: e.target.value } }))} /></Field>)}
      <Field label="Ghi chú" wide><textarea rows={2} value={form.note} onChange={set('note')} maxLength={1000} /></Field>
      {item && <label className="check wide"><input type="checkbox" checked={form.active} onChange={set('active')} /> Đang kinh doanh</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

const Level = ({ qty, min, unit, strong }) => <><span className={strong ? 'strong' : ''}>{fmtQty(qty)}</span> <span className="unit">{unit}</span>{qty <= 0 ? <small className="text-danger">hết hàng</small> : qty <= min && <small className="text-warn">dưới mức {fmtQty(min)}</small>}</>;

export default function Items({ config, toast }) {
  const [shown, setShown] = useState(200);
  const { data, error, reload } = useApi('/api/items');
  const { data: categories } = useApi('/api/categories');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ category: '', unit: '', active: '', stock: '' });
  const [editing, setEditing] = useState(null); const [importing, setImporting] = useState(false);
  const [viewing, setViewing] = useState(null);
  const units = useMemo(() => [...new Set((data ?? []).map((i) => i.unit))].sort(), [data]);
  const rows = (data ?? []).filter((i) => (!f.category || i.category === f.category) && (!f.unit || i.unit === f.unit)
    && (!f.active || String(i.active) === f.active)
    && (!f.stock || (f.stock === 'in' ? i.on_hand > 0 : f.stock === 'out' ? i.on_hand <= 0 : i.on_hand > 0 && i.on_hand <= i.min_stock))
    && normalize(i.code + ' ' + i.name + ' ' + i.barcode).includes(normalize(q)));
  return <>
    <PageHead title={config.labels.item}>
      {can('prices&stock') && <button className="button" onClick={() => setImporting(true)}>Nhập từ Excel</button>}
      {can('prices') && <button className="button primary" onClick={() => setEditing('new')}>Thêm {config.labels.itemShort}</button>}
    </PageHead>
    <List name="l-item" rows={data && rows.slice(0, shown)} error={error} onOpen={(i) => setViewing(i.id)} count={rows.length} onMore={() => setShown(shown + 300)}
      search={{ q, onQ: setQ, placeholder: 'Tìm tên, mã, mã vạch', values: f, onChange: setF, fields: [
      { key: 'category', label: 'Nhóm', type: 'select', options: (categories ?? []).map((c) => [c, c]) },
      { key: 'stock', label: 'Tồn kho', type: 'segmented', options: [['in', 'Còn hàng'], ['low', 'Dưới định mức'], ['out', 'Hết hàng']] },
      { key: 'active', label: 'Trạng thái', type: 'segmented', options: [['true', 'Đang kinh doanh'], ['false', 'Ngừng kinh doanh']] },
      { key: 'unit', label: 'Đơn vị tính', type: 'select', options: units.map((u) => [u, u]) },
    ] }}
      columns={[
        { key: 'item', title: config.labels.item, at: 'main', cell: (i) => <Product item={i} config={config} sub={i.code} tag={!i.active && <State>Ngừng bán</State>} /> },
        { key: 'category', title: 'Nhóm', cell: (i) => <span className="quiet">{i.category}</span> },
        { key: 'qty', title: 'Tồn kho', num: true, at: 'side', cell: (i) => <Level qty={i.on_hand} min={i.min_stock} unit={i.unit} /> },
        can('cost') && { key: 'cost', title: 'Giá vốn', num: true, cell: (i) => <Money value={i.cost} quiet /> },
        { key: 'price', title: 'Giá bán', num: true, at: 'end', cell: (i) => <Money value={i.price} /> },
      ]}
      foot={[`${rows.length.toLocaleString('vi-VN')} mã`]}
      none={{ icon: 'box', title: `Chưa có ${config.labels.itemShort} nào`, note: 'Nhập danh sách đang có trong Excel hoặc thêm từng món.', action: can('prices&stock') && <button className="button primary" onClick={() => setImporting(true)}>Nhập từ Excel</button> }} />
    {viewing && <ItemDetail id={viewing} config={config} onClose={() => setViewing(null)} onEdit={can('prices') ? (it) => { setViewing(null); setEditing(it); } : undefined} />}
    {importing && <Import kind="items" config={config} onClose={() => setImporting(false)} onDone={(text) => { setImporting(false); reload(); toast(text); }} />}
    {editing && <ItemForm item={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); reload(); toast('Đã lưu ' + config.labels.itemShort + '.'); }} />}
  </>;
}

export function Stock({ config }) {
  const [shown, setShown] = useState(200);
  const loc = useLocation();
  const initial = new URLSearchParams(loc.split('?')[1]).get('filter') ?? '';
  const { data: warehouses } = useApi('/api/warehouses');
  const { data: categories } = useApi('/api/categories');
  const [q, setQ] = useState('');
  const [f, setF] = useState({ warehouse: '', category: '', filter: initial });
  useEffect(() => setF((cur) => ({ ...cur, filter: initial })), [initial]);
  const wh = f.warehouse;
  const params = new URLSearchParams({ ...(wh && { warehouse: wh }), ...(f.filter && { filter: f.filter }), ...(f.category && { category: f.category }) }).toString();
  const { data, error } = useApi('/api/stock?' + params);
  const [viewing, setViewing] = useState(null);
  const rows = (data ?? []).filter((i) => normalize(i.code + ' ' + i.name).includes(normalize(q)));
  const active = (warehouses ?? []).filter((w) => w.active);
  const total = rows.reduce((s, r) => s + r.value, 0);
  return <>
    <PageHead title="Tồn kho">
      {can('stock&cost') && <button className="button" onClick={() => downloadCsv('/api/stock.csv?' + params, 'ton-kho.csv')}>Xuất Excel</button>}
      {config.warehousePages && can('stock') && <Link className="button primary" to="/kiem-kho/moi">Kiểm kho</Link>}
    </PageHead>
    <List name="l-stock" rows={data && rows.slice(0, shown)} error={error} onOpen={(r) => setViewing(r.id)} count={rows.length} onMore={() => setShown(shown + 300)}
      search={{ q, onQ: setQ, placeholder: 'Tìm tên, mã', values: f, onChange: setF, fields: [
      { key: 'warehouse', label: config.labels.warehouse, type: 'select', all: 'Tất cả ' + config.labels.warehouse.toLowerCase(), options: active.map((w) => [w.id, w.name]) },
      { key: 'filter', label: 'Trạng thái tồn', type: 'segmented', options: [['in', 'Còn hàng'], ['low', 'Sắp hết'], ['out', 'Hết hàng']] },
      { key: 'category', label: 'Nhóm', type: 'select', options: (categories ?? []).map((c) => [c, c]) },
    ] }}
      columns={[
        { key: 'item', title: config.labels.item, at: 'main', cell: (r) => <Product item={r} config={config} sub={r.code} /> },
        ...(!wh && active.length > 1 ? active.map((w) => ({ key: w.id, title: w.name, num: true, cell: (r) => <span className="quiet">{fmtQty(r.per_warehouse[w.id] ?? 0)}</span> })) : []),
        { key: 'qty', title: wh ? 'Tồn' : 'Tổng tồn', num: true, at: 'end', cell: (r) => <Level qty={r.qty} min={r.min_stock} unit={r.unit} strong /> },
        ...(can('cost') ? [{ key: 'cost', title: 'Giá vốn', num: true, cell: (r) => <Money value={r.cost} quiet /> }, { key: 'value', title: 'Giá trị tồn', num: true, at: 'side', cell: (r) => <Money value={r.value} quiet /> }] : []),
      ]}
      foot={[`${rows.length.toLocaleString('vi-VN')} mã`, rows.some((r) => r.low) && ['Cần nhập thêm', `${rows.filter((r) => r.low).length} mã`, 'text-warn'], can('cost') && ['Giá trị tồn', fmtMoney(total)]]}
      none={{ icon: 'box', title: 'Chưa có hàng trong kho', note: 'Nhập hàng hoặc kiểm kho để ghi số lượng đang có.' }} />
    {viewing && <ItemDetail id={viewing} config={config} onClose={() => setViewing(null)} />}
  </>;
}
