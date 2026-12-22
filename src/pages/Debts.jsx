import React, { useState } from 'react';
import { useApi, fmtMoney, normalize, downloadCsv } from '../lib.js';
import { PageHead, Badge, Empty, FilterBar } from '../ui.jsx';
import { CustomerDetail } from './Customers.jsx';
import { ReceiptForm } from './Receipts.jsx';

const BUCKETS = [['opening', 'Nợ đầu kỳ'], ['current', 'Chưa đến hạn'], ['d30', 'Trễ 1–30 ngày'], ['d60', 'Trễ 31–60'], ['over', 'Trễ trên 60']];

export default function Debts({ config, toast }) {
  const { data, error, reload } = useApi('/api/customers');
  const [q, setQ] = useState(''); const [f, setF] = useState({ age: '', group: '', limit: false });
  const [viewing, setViewing] = useState(null); const [pay, setPay] = useState(null);
  const prepaid = (c) => c.credit + c.deposits;
  const rows = (data ?? []).filter((c) => (c.receivable !== 0 || c.overdue > 0) && (!f.age || (f.age === 'prepaid' ? prepaid(c) > 0 : c.aging[f.age] > 0)) && (!f.group || c.group_id === f.group)
    && (!f.limit || (c.credit_limit > 0 && c.receivable > c.credit_limit)) && normalize(`${c.code} ${c.name} ${c.phone} ${c.phone.replace(/\s/g, '')}`).includes(normalize(q)))
    .sort((a, b) => b.overdue - a.overdue || b.receivable - a.receivable);
  const total = (fn) => rows.reduce((s, c) => s + fn(c), 0);
  return <>
    <PageHead title="Công nợ khách" sub={data ? `${rows.length} khách · nợ ${fmtMoney(total((c) => c.receivable))} ${config.currency.symbol} · quá hạn ${fmtMoney(total((c) => c.overdue))} ${config.currency.symbol}` : ''}>
      <button className="button" onClick={() => downloadCsv('/api/debts.csv', 'cong-no-khach.csv')}>Xuất Excel (CSV)</button></PageHead>
    <FilterBar q={q} onQ={setQ} placeholder="Tìm theo mã, tên, SĐT" values={f} onChange={setF} fields={[
      { key: 'age', label: 'Tuổi nợ', type: 'segmented', options: [...BUCKETS, ['prepaid', 'Có tiền trả trước']] },
      { key: 'group', label: 'Nhóm khách', type: 'select', options: config.customerGroups.map((g) => [g.id, g.label]) },
      { key: 'limit', label: 'Chỉ khách vượt hạn mức nợ', type: 'check' },
    ]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table">
      <thead><tr><th>{config.labels.customer}</th>{BUCKETS.map(([k, l]) => <th key={k} className="num">{l}</th>)}<th className="num">Trả trước</th><th className="num">Tổng nợ</th><th /></tr></thead>
      <tbody>{rows.map((c) => <tr key={c.id} className="clickable" onClick={() => setViewing(c.id)}>
        <td><b>{c.name}</b>{c.credit_limit > 0 && c.receivable > c.credit_limit && <Badge tone="red">Vượt hạn mức</Badge>}<div className="muted small">{c.code}{c.phone && ' · ' + c.phone}</div></td>
        {BUCKETS.map(([k]) => <td key={k} className={'num ' + (!c.aging[k] ? 'muted' : k.startsWith('d') || k === 'over' ? 'text-danger' : '')}>{c.aging[k] ? fmtMoney(c.aging[k]) : '–'}</td>)}
        <td className={'num ' + (prepaid(c) ? 'text-green' : 'muted')}>{prepaid(c) ? '−' + fmtMoney(prepaid(c)) : '–'}</td><td className="num"><b>{fmtMoney(c.receivable)}</b></td>
        <td className="num"><button className="button compact" onClick={(e) => { e.stopPropagation(); setPay(c.id); }}>Thu tiền</button></td></tr>)}</tbody>
      {rows.length > 0 && <tfoot><tr><td>Tổng</td>{BUCKETS.map(([k]) => <td key={k} className="num">{fmtMoney(total((c) => c.aging[k]))}</td>)}<td className="num">{fmtMoney(-total(prepaid))}</td><td className="num">{fmtMoney(total((c) => c.receivable))}</td><td /></tr></tfoot>}
    </table>{data && !rows.length && <Empty>Không có khách nợ phù hợp.</Empty>}</div>
    {viewing && <CustomerDetail id={viewing} config={config} toast={toast} onChanged={reload} onClose={() => setViewing(null)} />}
    {pay && <ReceiptForm config={config} customerId={pay} onClose={() => setPay(null)} onSaved={(r) => { setPay(null); reload(); toast(`Đã lưu ${r.number}.`); }} />}
  </>;
}
