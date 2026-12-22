import React from 'react';
import { useApi, fmtMoney, fmtQty, fmtDate, fmtDay, ORDER_STAGES, TONES, navigate } from '../lib.js';
import { PageHead, Badge, Link, Empty } from '../ui.jsx';

function Kpi({ label, value, note, tone, to }) {
  return <button className={'stat ' + (tone ?? '')} onClick={() => navigate(to)}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</button>;
}

function FlowChart({ flows }) {
  const max = Math.max(1, ...flows.map((d) => Math.max(d.revenue, d.collected)));
  const W = 600; const H = 180; const bw = W / flows.length; const h = (v) => (Math.max(0, v) / max) * H;
  return <figure className="chart">
    <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Doanh thu và tiền thu về 30 ngày gần nhất">
      {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1="0" x2={W} y1={H - t * H} y2={H - t * H} className="grid" />)}
      {flows.map((d, i) => <g key={d.day}>
        <title>{`${fmtDay(d.day)}: doanh thu ${fmtMoney(d.revenue)}, thu về ${fmtMoney(d.collected)}`}</title>
        <rect x={i * bw} width={bw} y="0" height={H} fill="transparent" />
        <rect x={i * bw + 2} width={bw / 2 - 2} y={H - h(d.revenue)} height={h(d.revenue)} className="bar-in" rx="1.5" />
        <rect x={i * bw + bw / 2} width={bw / 2 - 2} y={H - h(d.collected)} height={h(d.collected)} className="bar-out" rx="1.5" />
        {i % 5 === 4 && <text x={i === flows.length - 1 ? W : i * bw + bw / 2} y={H + 14} textAnchor={i === flows.length - 1 ? 'end' : 'middle'} className="axis">{d.day.slice(8)}/{d.day.slice(5, 7)}</text>}
      </g>)}
    </svg>
    <figcaption><span className="key in" />Doanh thu <span className="key out" />Tiền thu về <span className="muted">· cao nhất {fmtMoney(max)}</span></figcaption>
  </figure>;
}

export default function Overview({ config }) {
  const { data, error } = useApi('/api/sales/overview');
  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted">Đang tải…</p>;
  const sym = ' ' + config.currency.symbol; const change = data.revenue_before ? Math.round((data.revenue / data.revenue_before - 1) * 100) : null;
  return <>
    <PageHead title="Tổng quan" sub={config.brand.tagline} />
    <div className="kpis">
      <Kpi label="Doanh thu tháng này" value={fmtMoney(data.revenue) + sym} to="/don-hang"
        note={[config.showProfit && `Lãi gộp ${fmtMoney(data.profit)}`, change !== null && `${change >= 0 ? '+' : ''}${change}% so với cùng kỳ tháng trước`].filter(Boolean).join(' · ') || 'Chưa gồm VAT'} />
      <Kpi label="Tiền thu về tháng này" value={fmtMoney(data.collected) + sym} note="Đã trừ tiền hoàn khách" to="/thu-tien" />
      <Kpi label="Khách đang nợ" value={fmtMoney(data.receivable) + sym} note={data.overdue ? `Quá hạn ${fmtMoney(data.overdue)}` : 'Không có nợ quá hạn'} tone={data.overdue ? 'danger' : ''} to="/cong-no" />
      <Kpi label="Đơn chờ giao" value={data.to_deliver.length} note={`${data.open_quotes} báo giá đang chờ, ${fmtMoney(data.open_quotes_value)}${sym}`} tone={data.to_deliver.length ? 'warn' : ''} to="/don-hang?stage=open" />
    </div>
    <div className="grid-2">
      <section className="card"><h2>Doanh thu và tiền thu về 30 ngày</h2><FlowChart flows={data.flows} /></section>
      <section className="card"><h2>Đơn cần giao</h2>
        {data.to_deliver.length ? <ul className="feed">{data.to_deliver.slice(0, 6).map((o) => <li key={o.id}>
          <Link to={'/don-hang?open=' + o.id}><b>{o.number}</b> {o.customer_name}</Link>
          <span className={o.expected_at && o.expected_at < data.today ? 'text-danger small' : 'muted'}>{o.expected_at ? (o.expected_at < data.today ? 'Trễ hẹn ' : 'Hẹn giao ') + fmtDay(o.expected_at) : 'Chưa hẹn ngày'} · {fmtMoney(o.total)}</span>
          <Badge tone={TONES[o.stage]}>{ORDER_STAGES[o.stage]}</Badge></li>)}</ul> : <Empty>Đã giao hết các đơn.</Empty>}
      </section>
    </div>
    <div className="grid-2">
      <section className="card"><h2>Đơn gần đây</h2><ul className="feed">{data.recent.map((o) => <li key={o.id}>
        <Link to={'/don-hang?open=' + o.id}><b>{o.number}</b> {o.customer_name}</Link><span className="muted">{fmtDate(o.occurred_at)} · {fmtMoney(o.total)}{sym}</span>
        <Badge tone={TONES[o.stage]}>{ORDER_STAGES[o.stage]}</Badge></li>)}</ul></section>
      <section className="card"><h2>Nợ quá hạn</h2>
        {data.late.length ? <table className="table compact"><tbody>{data.late.map((c) => <tr key={c.id}><td><Link to={'/khach-hang?open=' + c.id}>{c.name}</Link></td><td className="muted">{c.late_days} ngày</td><td className="num text-danger">{fmtMoney(c.overdue)}</td></tr>)}</tbody></table>
          : <Empty>Không có khách nợ quá hạn.</Empty>}
        <h3>Khách mua nhiều nhất 30 ngày</h3><table className="table compact"><tbody>{data.top_customers.map((c) => <tr key={c.id}><td><Link to={'/khach-hang?open=' + c.id}>{c.name}</Link></td><td className="num">{fmtMoney(c.revenue)}</td></tr>)}</tbody></table>
        <h3>Hàng bán chạy 30 ngày</h3><table className="table compact"><tbody>{data.top_items.map((t) => <tr key={t.code}><td>{t.name}</td><td className="num">{fmtQty(t.qty)} {t.unit}</td></tr>)}</tbody></table>
      </section>
    </div>
  </>;
}
