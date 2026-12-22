import React, { useState } from 'react';
import { api, useApi, fmtMoney } from '../lib.js';
import { PageHead, Modal, Field, Badge } from '../ui.jsx';

function WarehouseForm({ wh, config, onClose, onSaved }) {
  const [form, setForm] = useState(wh ?? { code: '', name: '', address: '', active: true });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault(); setError('');
    try { await api('/api/warehouses' + (wh ? '/' + wh.id : ''), wh ? 'PUT' : 'POST', { ...form, active: Boolean(form.active) }); onSaved(); }
    catch (x) { setError(x.message); }
  }
  return <Modal title={(wh ? 'Sửa ' : 'Thêm ') + config.labels.warehouse.toLowerCase()} onClose={onClose}
    footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="wh-form">Lưu</button></>}>
    <form id="wh-form" className="form-grid" onSubmit={save}>
      <Field label="Mã" hint={wh ? '' : 'Bỏ trống để tự sinh'}><input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} maxLength={30} /></Field>
      <Field label="Tên"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={200} autoFocus /></Field>
      <Field label="Địa chỉ" wide><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={300} /></Field>
      {wh && <label className="check wide"><input type="checkbox" checked={Boolean(form.active)} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Đang sử dụng</label>}
      {error && <p className="form-error wide" role="alert">{error}</p>}
    </form>
  </Modal>;
}

export default function Warehouses({ config, toast }) {
  const { data, reload } = useApi('/api/warehouses');
  const [editing, setEditing] = useState(null);
  return <>
    <PageHead title={'Danh sách ' + config.labels.warehouse.toLowerCase()} sub="Mỗi kho có tồn riêng; chuyển hàng giữa các kho bằng phiếu chuyển kho.">
      <button className="button primary" onClick={() => setEditing('new')}>+ Thêm {config.labels.warehouse.toLowerCase()}</button>
    </PageHead>
    <div className="cards">{data?.map((w) => <article key={w.id} className="card wh-card">
      <div className="row"><h2>{w.name}</h2>{w.active ? <Badge tone="green">Đang dùng</Badge> : <Badge>Ngừng</Badge>}</div>
      <p className="muted">{w.code}{w.address ? ' · ' + w.address : ''}</p>
      <dl className="facts"><div><dt>Mã có tồn</dt><dd>{w.sku_count}</dd></div><div><dt>Giá trị tồn</dt><dd>{fmtMoney(w.stock_value)} {config.currency.symbol}</dd></div></dl>
      <button className="button compact" onClick={() => setEditing(w)}>Sửa</button>
    </article>)}</div>
    {editing && <WarehouseForm wh={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); reload(); toast('Đã lưu kho.'); }} />}
  </>;
}
