// A quote or an order beside its list, or in a tab: the goods and the sums on the left, the customer and what happened on the right.
import type { ReactNode } from 'react';
import { dayName, Info, type Fact } from '../../kit/list';
import { PaneSheet } from '../../kit/pane';
import { Photo } from '../../kit/ui';
import { useApi } from '../../shared/api';
import { fmtDate, fmtDateTime, fmtDay, fmtMoney, fmtQty } from '../../shared/format';
import { Link } from '../../shared/router';
import { can } from '../../shared/session';
import type { App, DocView } from '../../shared/types.gen';
import { customer as customerView } from './api';
import { PAYMENT, stageName, type DocKind } from './labels';
import type { Event } from './Sales';

interface Props { doc: DocView; kind: DocKind; config: App; actions: ReactNode; onClose: () => void; /** Where its goods can still be changed. */ edit: string; error: string; history: Event[]; /** Paid from money the customer left before. */ general: number; facts: Fact[]; link: ReactNode }
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export default function DocPane({ doc: d, kind, config, actions, onClose, edit, error, history, general, facts, link }: Props) {
  const isOrder = kind === 'order'; const live = isOrder && !['draft', 'cancelled'].includes(d.status); const shop = config.salesPages; const ahead = ['confirmed', 'partial', 'sent'].includes(d.stage);
  const { data: c } = useApi(shop && can('sell|money|reports') ? customerView(d.customer_id) : null); const before = c?.orders.filter((o) => o.id !== d.id && !['draft', 'cancelled'].includes(o.stage)).slice(0, 4) ?? [];
  const net = live ? d.net : d.total; const share = net > 0 ? Math.min(100, Math.round(d.paid / net * 100)) : 100; const old = c ? c.receivable - d.outstanding : 0;
  const late = live && ['confirmed', 'partial'].includes(d.stage) && d.expected_at !== '' && new Date(d.expected_at + 'T23:59') < new Date();
  const when = [lower(isOrder ? `Đặt ${lower(dayName(d.occurred_at))}` : `Lập ${lower(dayName(d.occurred_at))}`), isOrder && d.expected_at && `hẹn giao ${fmtDay(d.expected_at).slice(0, 5)}`, !isOrder && d.valid_until && `hiệu lực đến ${fmtDay(d.valid_until).slice(0, 5)}`].filter(Boolean).join(', ');
  const where = live && d.stage !== 'delivered' ? `${stageName(kind, d.stage, shop)}` : live && d.remaining > 0 ? `Chờ thu ${fmtMoney(d.remaining)}` : stageName(kind, d.stage, shop);
  const row = (label: string, value: ReactNode, strong = false) => <div className={strong ? 'strong' : ''}><dt>{label}</dt><dd>{value}</dd></div>;
  return <PaneSheet title={d.customer.name} tab={d.number} tag={<span className={'pill' + (ahead ? ' wait' : '')}>{stageName(kind, d.stage, shop)}</span>} sub={<p>{d.number}, {when}{late && <b className="text-danger"> đã trễ hẹn</b>}</p>} onClose={onClose}
    footer={<><button type="button" className="button" data-key="Ctrl P" onClick={() => window.print()}>In</button>{actions}</>}>
    <div className="doc-pane no-print">
      <div className="doc-main">
        {error && <p className="form-error" role="alert">{error}</p>}
        {link}
        <section className="panel">
          <div className="doc-money"><div><span>{live ? d.remaining > 0 ? 'Còn phải thu' : 'Đã thu đủ' : 'Tổng tiền'}</span><strong className={d.late_days > 0 ? 'text-danger' : ''}>{fmtMoney(live && d.remaining > 0 ? d.remaining : net)}</strong>{d.late_days > 0 && <small className="text-danger">trễ hạn {d.late_days} ngày</small>}</div>
            {live && <div className="paid"><p><span>{PAYMENT[d.payment ?? 'unpaid']} {d.paid > 0 && <b>{fmtMoney(d.paid)}</b>}</span><b>{share}%</b></p><span className="paid-bar" role="img" aria-label={`Đã thu ${share}%`}><i style={{ width: share + '%' }} /></span></div>}</div>
          <ul className="doc-goods">{d.lines.map((l) => <li key={l.id}>{shop && <Photo item={l} config={config} />}<div><b>{l.name}</b><small>{l.code}{d.warehouse_name && `, ${d.warehouse_name}`}</small>{l.note && <small><i>{l.note}</i></small>}
            <span>{fmtQty(l.qty)} {l.unit} x {fmtMoney(l.unit_price)}{l.discount_pct ? `, giảm ${fmtQty(l.discount_pct)}%` : ''}</span>
            {live && l.delivered > 0 && l.left > 0 && <small>đã giao {fmtQty(l.delivered)}</small>}{l.returned > 0 && <small>đã trả {fmtQty(l.returned)}</small>}{live && l.left > l.stock && <small className="text-danger">kho thiếu {fmtQty(l.left - Math.max(0, l.stock))}</small>}</div><strong>{fmtMoney(l.amount)}</strong></li>)}</ul>
          {edit && <Link className="doc-add" to={edit}>+ Thêm hàng hoặc sửa</Link>}
          <div className="doc-foot"><Info rows={facts} /><dl className="totals">{row(shop ? 'Tiền hàng' : 'Cộng', fmtMoney(d.subtotal))}{d.discount > 0 && row('Giảm giá', '−' + fmtMoney(d.discount))}{d.tax_rate > 0 && row(`Thuế ${d.tax_rate}%`, fmtMoney(d.tax))}{d.fee > 0 && row(config.labels.fee, fmtMoney(d.fee))}{row('Tổng tiền', fmtMoney(d.total), true)}
            {isOrder && d.returned_total > 0 && row('Khách trả hàng', '−' + fmtMoney(d.returned_total))}{isOrder && config.showProfit && (d.deliveries ?? []).length > 0 && can('cost') && row('Lãi gộp phần đã giao', fmtMoney(d.revenue - d.cost))}</dl></div>
        </section>
      </div>
      <aside>
        <section className="panel"><h3>{config.labels.customer}</h3><p><Link to={'/khach-hang?open=' + d.customer_id}><b>{d.customer.contact || d.customer.name}</b></Link></p>{d.customer.phone && <p><a href={'tel:' + d.customer.phone.replace(/\s/g, '')}>{d.customer.phone}</a></p>}{d.customer.address && <p className="muted">{d.customer.address}</p>}
          {c && old > 0 && <p className="old-debt"><span>Nợ đơn cũ</span><b className={c.overdue > 0 ? 'text-danger' : ''}>{fmtMoney(old)}</b></p>}</section>
        <section className="panel"><h3>Diễn biến</h3><ol className="course"><li><b>{isOrder ? 'Tạo đơn' : 'Lập báo giá'}</b><small>{fmtDateTime(d.occurred_at)}{d.salesperson && `, ${d.salesperson}`}</small></li>
          {[...history].reverse().map((h) => <li key={h.key}><Link to={h.to}>{h.title}</Link><small>{fmtDateTime(h.at)}{h.value && `, ${h.value}`}</small></li>)}{general > 0 && <li><b>Trừ tiền khách trả trước</b><small>{fmtMoney(general)}</small></li>}
          <li className="now" aria-current="step"><b className={late ? 'text-danger' : ''}>{where}</b>{late && <small>hẹn {fmtDay(d.expected_at)}</small>}</li></ol></section>
        {before.length > 0 && <section className="panel"><h3>Khách từng mua</h3><ul className="bought">{before.map((o) => <li key={o.id}><Link to={'/don-hang?open=' + o.id}><Photo item={o.goods.find((g) => g.image) ?? null} config={config} /><span>{o.goods[0]?.name ?? o.number}<small>{fmtDate(o.occurred_at)}</small></span><b>{fmtMoney(o.net)}</b></Link></li>)}</ul></section>}
      </aside>
    </div></PaneSheet>;
}
