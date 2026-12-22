import React, { useState } from 'react';
import { useApi, fmtDateTime } from '../lib.js';
import { PageHead, Empty, FilterBar, More, dateRange } from '../ui.jsx';

export default function Audit() {
  const [q, setQ] = useState(''); const [f, setF] = useState({ time: null, user: '', approved: false }); const [limit, setLimit] = useState(100); const [from, to] = dateRange(f.time);
  const { data, error } = useApi('/api/audit?' + new URLSearchParams(Object.entries({ q, from, to, user: f.user, approved: f.approved ? '1' : '', limit }).filter(([, v]) => v)));
  return <><PageHead title="Nhật ký" /><FilterBar q={q} onQ={setQ} placeholder="Tìm theo việc, số chứng từ, tên" values={f} onChange={setF} fields={[{ key: 'time', label: 'Thời gian', type: 'daterange' }, { key: 'user', label: 'Người làm', type: 'select', options: (data?.users ?? []).map((u) => [u, u]) }, { key: 'approved', label: 'Chỉ việc có quản lý duyệt', type: 'check' }]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table roomy t-audit"><thead><tr><th>Thời gian</th><th>Người làm</th><th>Việc</th><th>Chi tiết</th></tr></thead>
      <tbody>{data?.rows.map((r) => <tr key={r.id}><td>{fmtDateTime(r.at)}</td><td>{r.user_name}{r.approved_by && <small>{r.approved_by} duyệt</small>}</td><td><b>{r.action}</b> {r.target}</td><td className="muted">{r.detail}</td></tr>)}</tbody></table>
      {data && !data.rows.length && <Empty>Chưa có ghi nhận nào.</Empty>}<More shown={data?.rows.length} count={data?.count} onMore={() => setLimit(limit + 200)} /></div></>;
}
