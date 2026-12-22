import React from 'react';
import { fmtMoney, fmtQty, fmtDate, fmtDateTime, fmtDay, moneyWords } from './lib.js';

export function CompanyHead({ config }) {
  const c = config.company;
  return <div className="print-company"><div><b>{c.name}</b><br />{c.address}<br />ĐT: {c.phone}{c.taxCode && <> · MST: {c.taxCode}</>}</div>{c.bank && <div>Tài khoản<br />{c.bank}</div>}</div>;
}

// A4 quote / order
export function PrintDoc({ doc: d, kind, config }) {
  const row = (label, value, strong) => <div className={strong ? 'strong' : ''}><dt>{label}</dt><dd>{value}</dd></div>;
  return <div className="print-only"><CompanyHead config={config} />
    <div className="print-head"><h2>{config.labels[kind].toUpperCase()}</h2><p>Số: {d.number} · Ngày {fmtDate(d.occurred_at)}{d.valid_until && ` · Có hiệu lực đến ${fmtDay(d.valid_until)}`}</p></div>
    <p>{config.labels.customer}: <b>{d.customer.name}</b>{d.customer.phone && ` · ĐT: ${d.customer.phone}`}{d.customer.tax_code && ` · MST: ${d.customer.tax_code}`}</p>
    {d.address && <p>Địa chỉ giao: {d.address}</p>}{d.salesperson && <p>Nhân viên bán: {d.salesperson}</p>}{d.note && <p>Ghi chú: {d.note}</p>}
    <table className="table compact"><thead><tr><th>#</th><th>Mã</th><th>Tên</th><th>ĐVT</th><th className="num">SL</th><th className="num">Đơn giá</th><th className="num">CK</th><th className="num">Thành tiền</th></tr></thead>
      <tbody>{d.lines.map((l, i) => <tr key={l.id}><td>{i + 1}</td><td>{l.code}</td><td>{l.name}</td><td>{l.unit}</td><td className="num">{fmtQty(l.qty)}</td><td className="num">{fmtMoney(l.unit_price)}</td><td className="num">{l.discount_pct ? fmtQty(l.discount_pct) + '%' : ''}</td><td className="num">{fmtMoney(l.amount)}</td></tr>)}</tbody></table>
    <dl className="totals">{row('Tiền hàng', fmtMoney(d.subtotal))}{d.discount > 0 && row('Giảm giá', '−' + fmtMoney(d.discount))}{d.tax_rate > 0 && row(`VAT ${d.tax_rate}%`, fmtMoney(d.tax))}{d.fee > 0 && row(config.labels.fee, fmtMoney(d.fee))}
      {row('Tổng cộng', `${fmtMoney(d.total)} ${config.currency.symbol}`, true)}{d.paid > 0 && row('Đã thu', fmtMoney(d.paid))}{d.paid > 0 && row('Còn phải thu', fmtMoney(d.remaining))}</dl>
    {config.currency.code === 'VND' && <p>Bằng chữ: <i>{moneyWords(d.total)}</i></p>}
    {kind === 'quote' && config.quoteTerms && <p>{config.quoteTerms}</p>}
    <div className="signatures"><div>Người lập</div><div /><div>{kind === 'order' ? 'Khách hàng' : 'Khách xác nhận'}</div></div></div>;
}

// 80mm till receipt; `cash` = { given, change }
export function Till({ doc: d, config, cash }) {
  const c = config.company;
  const row = (label, value, strong) => <div className={strong ? 'strong' : ''}><span>{label}</span><span>{value}</span></div>;
  // Browsers have no "auto" paper height, so size the slip to its content (long names wrap to a second line).
  const height = 85 + d.lines.reduce((mm, l) => mm + 9 + 4 * Math.floor(l.name.length / 38), 0);
  return <div className="till"><style>{`@media print { @page { size: 80mm ${height}mm; margin: 3mm; } }`}</style>
    <header><b>{c.name}</b><p>{c.address}</p><p>ĐT: {c.phone}</p><h2>HÓA ĐƠN BÁN HÀNG</h2><p>{d.number} · {fmtDateTime(d.occurred_at)}</p>{d.salesperson && <p>Thu ngân: {d.salesperson}</p>}<p>Khách: {d.customer.name}</p></header>
    <ul>{d.lines.map((l) => <li key={l.id}><p>{l.name}</p><div><span>{fmtQty(l.qty)} {l.unit} × {fmtMoney(l.unit_price)}{l.discount_pct ? ` −${fmtQty(l.discount_pct)}%` : ''}</span><span>{fmtMoney(l.amount)}</span></div></li>)}</ul>
    <section>{d.discount > 0 && row('Giảm giá', '−' + fmtMoney(d.discount))}{d.tax > 0 && row(`VAT ${d.tax_rate}%`, fmtMoney(d.tax))}{row('Tổng cộng', fmtMoney(d.total), true)}
      {cash?.given > 0 && row('Khách đưa', fmtMoney(cash.given))}{cash?.change > 0 && row('Tiền thối', fmtMoney(cash.change))}{d.remaining > 0 && row('Còn nợ', fmtMoney(d.remaining))}</section>
    <footer>Cảm ơn quý khách!</footer></div>;
}
