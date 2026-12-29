// The opening pages of two layouts: one picture for each task, or the money of the month with what has to be done.
import { docs, overview } from '../../domains/sales/api';
import { stageName } from '../../domains/sales/labels';
import Overview from '../../domains/sales/Overview';
import { Icon } from '../../kit/icons';
import { Photo, type PageProps } from '../../kit/ui';
import { useApi } from '../../shared/api';
import { fmtDay, fmtMoney, fmtQty } from '../../shared/format';
import { Link } from '../../shared/router';
import { can } from '../../shared/session';
import { useLate, useStoreCounts } from './counts';
import { PICTURES } from './sections';

type Picture = keyof typeof PICTURES;
export function TilesHome({ config }: PageProps) {
  const { ready, late, deliver, overdue, people } = useLate(''); const n = useStoreCounts(); const { data } = useApi(can('reports') ? overview : null); const l = config.labels;
  const tiles = ([['don', '/don-hang', l.order, n.today ? `${n.today} đơn mới hôm nay` : 'Hôm nay chưa có đơn', false, 'sell|money|stock|reports'], ['xe', '/giao-hang', l.shipment, late ? `${late} đơn trễ hẹn giao` : deliver ? `${deliver} đơn cần giao` : 'Đã giao hết', late > 0, 'sell|money|stock|reports'],
    ['vi', '/cong-no', 'Thu tiền nợ', overdue ? `${overdue} khách quá hạn` : 'Không ai quá hạn', overdue > 0, 'sell|money|reports'], ['hang', '/hang-hoa', l.item, `${n.goods} mặt hàng`, false, 'sell|stock|prices|reports'], ['kho', '/ton-kho', 'Kho', n.low ? `${n.low} mặt hàng sắp hết` : 'Đủ hàng', false, 'sell|stock|prices|reports'],
    ['khach', '/khach-hang', l.customer, `${people} khách`, false, 'sell|money|reports']] satisfies [Picture, string, string, string, boolean, string][]).filter((t) => can(t[5]));
  return <div className="tiles-home" data-wait={ready ? undefined : ''}><div className="tasks" style={{ '--columns': Math.max(2, Math.ceil(tiles.length / 2)) } as React.CSSProperties} data-sells={can('sell') || undefined}>
    {can('sell') && <Link to="/pos" className="task big"><b>Bán tại quầy</b><small>Chọn hàng, tính tiền, in hóa đơn</small><img src={PICTURES.quay} alt="" /><span>Bắt đầu bán</span></Link>}
    {tiles.map(([p, to, name, note, bad]) => <Link key={to} to={to} className="task"><b>{name}</b><small className={bad ? 'text-danger' : ''}>{ready ? note : ' '}</small><img className={'p-' + p} src={PICTURES[p]} alt="" /></Link>)}</div>
    {can('reports') && <section className="takings"><img src={PICTURES.bieudo} alt="" /><div className="now"><span>Hôm nay bán được</span><strong>{data ? fmtMoney(data.flows.at(-1)?.revenue) : ' '}</strong></div><div><span>Tháng này</span><b>{data ? fmtMoney(data.revenue) : ' '}</b></div><div><span>Khách đang nợ</span><b>{data ? fmtMoney(data.receivable) : ' '}</b></div><Link to="/bao-cao" className="button">Xem báo cáo</Link></section>}
  </div>;
}

export function DockHome(props: PageProps) {
  const { config } = props; const reports = can('reports'); const { data, error } = useApi(reports ? overview : null); const { late, deliver, overdue, ready } = useLate(''); const n = useStoreCounts();
  const { data: recent } = useApi(reports ? null : docs('order', { limit: 6 }));
  if (error) return <p className="form-error">{error}</p>; if ((reports && !data) || !ready) return <div className="home-wait" data-wait aria-label="Đang tải"><i /><i /><i /></div>;
  if (data?.unused) return <Overview {...props} />;
  const todo = ([[late, 'đơn trễ hẹn giao', '/don-hang?stage=open', true], [overdue, 'khách nợ quá hạn', '/cong-no', true], [deliver - late, 'đơn cần giao', '/don-hang?stage=open', false], [data?.shipping.length ?? 0, 'vận đơn đang giao', '/giao-hang', false], [data?.open_quotes ?? 0, 'báo giá chờ khách trả lời', '/bao-gia', false], [n.low, 'mặt hàng sắp hết', '/ton-kho?filter=low', false]] satisfies [number, string, string, boolean][]).filter(([x]) => x > 0);
  const flows = data?.flows ?? []; const top = Math.max(1, ...flows.map((d) => d.revenue)); const change = data?.revenue_before ? Math.round((data.revenue / data.revenue_before - 1) * 100) : null;
  return <div className={'dock-home' + (reports ? '' : ' plain')}><div className="dock-first">
    {data && <section className="glass money"><div className="money-top"><div><span>Doanh thu tháng này</span><strong>{fmtMoney(data.revenue)}</strong><p>{[config.showProfit && can('cost') && <>Lãi gộp <b>{fmtMoney(data.profit)}</b></>, change !== null && `${change >= 0 ? 'tăng' : 'giảm'} ${Math.abs(change)}% so với cùng kỳ tháng trước`].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && ', '}{x}</span>)}</p></div><div className="money-now"><span>Hôm nay</span><b>{fmtMoney(flows.at(-1)?.revenue)}</b></div></div>
      <div className="days" role="img" aria-label="Doanh thu 30 ngày gần nhất">{flows.map((d, i) => <i key={d.day} className={i === flows.length - 1 ? 'today' : d.revenue ? '' : 'none'} style={{ height: d.revenue ? Math.max(5, d.revenue / top * 100) + '%' : undefined }} title={`${fmtDay(d.day).slice(0, 5)}: ${fmtMoney(d.revenue)}`} />)}</div>
      <div className="days-axis">{[0, 7, 14, 22, 29].map((i) => <span key={i}>{i === 29 ? 'hôm nay' : fmtDay(flows[i]?.day).slice(0, 5)}</span>)}</div></section>}
    <section className="glass todo"><h2>Việc cần làm</h2>{todo.length ? <ul>{todo.map(([x, text, to, bad]) => <li key={text}><Link to={to}><b className={bad ? 'text-danger' : ''}>{x}</b><span>{text}</span><Icon name="next" size={18} /></Link></li>)}</ul> : <p className="muted">Không còn việc nào đang chờ.</p>}</section></div>
    {!reports && recent && recent.rows.length > 0 && <section className="best"><header><h2>Đơn gần đây</h2><Link to="/don-hang">Xem tất cả đơn hàng</Link></header><ul>{recent.rows.slice(0, 6).map((d) => <li key={d.id}><Link to={'/don-hang?open=' + d.id}>{d.goods[0] && <Photo item={d.goods[0]} config={config} />}<b>{d.customer_name}</b><small>{fmtMoney(d.total)}, {stageName('order', d.stage, config.salesPages)?.toLowerCase()}</small></Link></li>)}</ul></section>}
    {data && data.top_items.length > 0 && <section className="best"><header><h2>Bán chạy 30 ngày</h2><Link to="/hang-hoa">Xem tất cả hàng hóa</Link></header><ul>{data.top_items.slice(0, 6).map((t) => <li key={t.id}><Link to={'/hang-hoa?open=' + t.id}><Photo item={t} config={config} /><b>{t.name}</b><small>{fmtQty(t.qty)} {t.unit}</small></Link></li>)}</ul></section>}
  </div>;
}
