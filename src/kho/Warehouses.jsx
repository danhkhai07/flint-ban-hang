import React, { useState } from 'react';
import { api, useApi, fmtMoney } from '../lib.js';
import { PageHead, Modal, Field } from '../ui.jsx';
import { List, Lead, State, Money } from '../list.jsx';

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
  const { data, error, reload } = useApi('/api/warehouses');
  const [editing, setEditing] = useState(null);
  return <>
    <PageHead title={'Danh sách ' + config.labels.warehouse.toLowerCase()}><button className="button primary" onClick={() => setEditing('new')}>Thêm {config.labels.warehouse.toLowerCase()}</button></PageHead>
    <List name="l-wh" rows={data} error={error} onOpen={setEditing}
      columns={[
        { key: 'name', title: config.labels.warehouse, at: 'main', cell: (w) => <Lead title={w.name} sub={[w.code, w.address].filter(Boolean).join(' · ')} tag={!w.active && <State>Ngừng dùng</State>} /> },
        { key: 'skus', title: 'Mặt hàng đang có', num: true, cell: (w) => <span className="quiet">{w.sku_count}</span> },
        { key: 'value', title: 'Giá trị tồn', num: true, at: 'end', cell: (w) => <Money value={w.stock_value} /> },
      ]}
      foot={data && [`${data.length} ${config.labels.warehouse.toLowerCase()}`, ['Giá trị tồn', fmtMoney(data.reduce((s, w) => s + w.stock_value, 0))]]} />
    {editing && <WarehouseForm wh={editing === 'new' ? null : editing} config={config} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); reload(); toast('Đã lưu kho.'); }} />}
  </>;
}
