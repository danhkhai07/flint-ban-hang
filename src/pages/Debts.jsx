import React, { useState } from 'react';
import { useApi, fmtMoney, normalize, downloadCsv } from '../lib.js';
import { PageHead, Badge, Empty, FilterBar } from '../ui.jsx';
import { CustomerDetail } from './Customers.jsx';
import { ReceiptForm, MoneyTabs } from './Receipts.jsx';

export const BUCKETS = [['opening', 'Nợ đầu kỳ'], ['current', 'Chưa đến hạn'], ['d30', 'Trễ 1–30 ngày'], ['d60', 'Trễ 31–60 ngày'], ['over', 'Trễ trên 60 ngày']];
function AgeBar({ aging, thin }) {
  const total = BUCKETS.reduce((s, [k]) => s + aging[k], 0);
  return <div className={'age-bar' + (thin ? ' thin' : '')} role="img" aria-label={BUCKETS.filter(([k]) => aging[k]).map(([k, l]) => `${l} ${fmtMoney(aging[k])}`).join(', ')}>
    {BUCKETS.map(([k, l]) => aging[k] > 0 && <span key={k} className={'age-' + k} style={{ flexGrow: aging[k] / total }} title={`${l}: ${fmtMoney(aging[k])}`} />)}</div>;
}

export default function Debts({ config, toast }) {
  const { data, error, reload } = useApi('/api/customers');
  const [q, setQ] = useState(''); const [f, setF] = useState({ age: '', group: '', limit: false });
  const [viewing, setViewing] = useState(null); const [pay, setPay] = useState(null);
  const prepaid = (c) => c.credit + c.deposits;
  const rows = (data ?? []).filter((c) => (c.receivable !== 0 || c.overdue > 0) && (!f.age || (f.age === 'prepaid' ? prepaid(c) > 0 : c.aging[f.age] > 0)) && (!f.group || c.group_id === f.group)
    && (!f.limit || (c.credit_limit > 0 && c.receivable > c.credit_limit)) && normalize(`${c.code} ${c.name} ${c.phone} ${c.phone.replace(/\s/g, '')}`).includes(normalize(q)))
    .sort((a, b) => b.overdue - a.overdue || b.receivable - a.receivable);
  const total = (fn) => rows.reduce((s, c) => s + fn(c), 0);
  const aging = Object.fromEntries(BUCKETS.map(([k]) => [k, total((c) => c.aging[k])]));
  return <>
    <PageHead title="Thu tiền và công nợ">
      <button className="button" onClick={() => downloadCsv('/api/debts.csv', 'cong-no-khach.csv')}>Xuất Excel</button><button className="button primary" onClick={() => setPay('any')}>Thu tiền khách</button></PageHead>
    <MoneyTabs value="/cong-no" />
    {data && <section className="card debt-summary"><div className="debt-total"><span>Khách đang nợ</span><strong>{fmtMoney(total((c) => c.receivable))}<small> {config.currency.symbol}</small></strong>{total(prepaid) > 0 && <small>đã trừ {fmtMoney(total(prepaid))} khách trả trước</small>}</div>
      <div className="debt-ages"><AgeBar aging={aging} /><dl>{BUCKETS.map(([k, l]) => <div key={k}><dt><i className={'age-' + k} />{l}</dt><dd>{fmtMoney(aging[k])}</dd></div>)}</dl></div></section>}
    <FilterBar q={q} onQ={setQ} placeholder="Tìm theo mã, tên, SĐT" values={f} onChange={setF} fields={[
      { key: 'age', label: 'Tuổi nợ', type: 'segmented', options: [...BUCKETS, ['prepaid', 'Có tiền trả trước']] },
      { key: 'group', label: 'Nhóm khách', type: 'select', options: config.customerGroups.map((g) => [g.id, g.label]) },
      { key: 'limit', label: 'Chỉ khách vượt hạn mức nợ', type: 'check' },
    ]} />
    {error && <p className="form-error">{error}</p>}
    <div className="table-wrap card flush"><table className="table roomy t-debt">
      <thead><tr><th>{config.labels.customer}</th><th>Tuổi nợ</th><th className="num">Quá hạn</th><th className="num">Tổng nợ</th><th /></tr></thead>
      <tbody>{rows.map((c) => <tr key={c.id} className="clickable" onClick={() => setViewing(c.id)}>
        <td><b>{c.name}</b>{c.credit_limit > 0 && c.receivable > c.credit_limit && <Badge tone="red">Vượt hạn mức</Badge>}<small>{c.phone || c.code}</small></td><td className="age-cell"><AgeBar thin aging={c.aging} /></td>
        <td className="num">{c.overdue > 0 ? <span className="text-danger">{fmtMoney(c.overdue)}<small className="text-danger">trễ {c.late_days} ngày</small></span> : <span className="muted">0</span>}</td>
        <td className="num"><b>{fmtMoney(c.receivable)}</b>{prepaid(c) > 0 && <small>đã trừ {fmtMoney(prepaid(c))} trả trước</small>}</td>
        <td className="num"><button className="button compact" onClick={(e) => { e.stopPropagation(); setPay(c.id); }}>Thu tiền</button></td></tr>)}</tbody>
    </table>{data && !rows.length && <Empty>Không có khách nợ phù hợp.</Empty>}</div>
    {viewing && <CustomerDetail id={viewing} config={config} toast={toast} onChanged={reload} onClose={() => setViewing(null)} />}
    {pay && <ReceiptForm config={config} customerId={pay === 'any' ? '' : pay} onClose={() => setPay(null)} onSaved={(r) => { setPay(null); reload(); toast(`Đã lưu ${r.number}.`); }} />}
  </>;
}
