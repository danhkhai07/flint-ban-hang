import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, useApi, fmtMoney, fmtQty, navigate, linePrice, bookPrice, bookFor, lineAmount } from '../lib.js';
import { Combo, MoneyInput } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { Till, PickSlip, ReturnSlip, usePrint } from '../print.jsx';
import { CustomerForm } from './Customers.jsx';
import { blank, billName, totals, fromOrder, store, DEFAULTS, MAX_BILLS } from '../pos/bill.js';
import { GoodsSearch, QuickPick } from '../pos/Goods.jsx';
import Lines from '../pos/Lines.jsx';
import { Pay, Done } from '../pos/Pay.jsx';
import ReturnPane from '../pos/Return.jsx';
import { Burger, Recent, Options, Shortcuts } from '../pos/Burger.jsx';

function useNarrow() {
  const q = useMemo(() => window.matchMedia('(max-width: 820px)'), []); const [on, setOn] = useState(q.matches);
  useEffect(() => { const f = () => setOn(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return on;
}

function AddTab({ onNew, onReturn, full }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, [open]);
  const run = (fn) => () => { setOpen(false); fn(); };
  return <div className="add-tab" ref={ref} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}><button className="icon-btn" aria-label="Mở thêm" aria-haspopup="menu" aria-expanded={open} disabled={full} title={full ? `Tối đa ${MAX_BILLS} phiếu cùng lúc` : ''} onClick={() => setOpen(!open)}><Icon name="plus" size={18} /></button>
    {open && <div className="burger-menu" role="menu"><div><button role="menuitem" onClick={run(() => onNew('sale'))}><Icon name="order" /><span>Hóa đơn bán hàng</span><small>F6</small></button>
      <button role="menuitem" onClick={run(() => onNew('order'))}><Icon name="clock" /><span>Đơn đặt hàng</span></button><button role="menuitem" onClick={run(onReturn)}><Icon name="undo" /><span>Khách trả hàng</span></button></div></div>}</div>;
}

function ShipForm({ ship, onChange, config, due }) {
  const set = (k, v) => onChange({ ...ship, [k]: v });
  return <div className="side-form" aria-label="Thông tin giao hàng">
    <div className="pair"><label><span className="side-label">Người nhận</span><input value={ship.recipient} maxLength={120} onChange={(e) => set('recipient', e.target.value)} /></label>
      <label><span className="side-label">Điện thoại</span><input value={ship.phone} inputMode="tel" maxLength={60} onChange={(e) => set('phone', e.target.value)} /></label></div>
    <label><span className="side-label">Địa chỉ giao</span><textarea rows={2} value={ship.address} maxLength={300} onChange={(e) => set('address', e.target.value)} /></label>
    <div className="pair"><label><span className="side-label">Đơn vị giao</span><select value={ship.carrier} onChange={(e) => set('carrier', e.target.value)}><option value="">Chưa chọn</option>{(config.carriers ?? []).map((c) => <option key={c}>{c}</option>)}</select></label>
      <label><span className="side-label">Mã vận đơn</span><input value={ship.tracking} maxLength={60} onChange={(e) => set('tracking', e.target.value)} /></label></div>
    <div className="pair"><label><span className="side-label">Số kiện</span><input type="number" min="1" value={ship.packages} onChange={(e) => set('packages', e.target.value)} /></label>
      <label><span className="side-label">Phí trả đơn vị giao</span><MoneyInput placeholder="0" value={ship.cost} onChange={(v) => set('cost', v)} /></label></div>
    <label><span className="side-label">Ghi chú giao hàng</span><input value={ship.note} maxLength={300} onChange={(e) => set('note', e.target.value)} /></label>
    <label className="check"><input type="checkbox" checked={ship.cod} onChange={(e) => set('cod', e.target.checked)} />Thu hộ tiền khi giao (COD){ship.cod && due > 0 && <b> {fmtMoney(due)}</b>}</label>
  </div>;
}

export default function Pos({ config, toast }) {
  const disk = useMemo(() => store(config), []); const saved = useMemo(disk.load, []);
  const [bills, setBills] = useState(saved.bills?.length ? saved.bills : [blank([])]); const [current, setCurrent] = useState(saved.current ?? '');
  const [wh, setWh] = useState(saved.wh ?? ''); const [cashier, setCashier] = useState(saved.staff ?? ''); const [settings, setSettings] = useState({ ...DEFAULTS, ...saved.settings });
  const [step, setStep] = useState('cart'); const [done, setDone] = useState(null); const [dialog, setDialog] = useState(''); const [cartOpen, setCartOpen] = useState(false);
  const [slip, print] = usePrint(); const search = useRef(null); const returnNow = useRef(null); const narrow = useNarrow();
  const { data: warehouses } = useApi('/api/warehouses'); const { data: customers, reload: reloadCustomers } = useApi('/api/customers'); const { data: books } = useApi('/api/price-books');
  const bill = bills.find((b) => b.key === current) ?? bills[0];
  const active = (warehouses ?? []).filter((w) => w.active); const warehouse = active.find((w) => w.id === (bill.wh || wh)) ?? active[0];
  const { data: stock, reload: reloadStock, error } = useApi(warehouse ? '/api/sales/stock?warehouse=' + warehouse.id : null);
  useEffect(() => disk.save({ bills, current, wh, staff: cashier, settings }), [bills, current, wh, cashier, settings]);
  useEffect(() => { document.querySelector('.bill-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [bill.key, bills.length]);
  const staff = bill.order?.salesperson ?? cashier; const setStaff = (v) => bill.order?.salesperson !== undefined ? patch((b) => ({ order: { ...b.order, salesperson: v } })) : setCashier(v); // an existing order keeps its own seller

  const items = useMemo(() => new Map((stock ?? []).map((i) => [i.id, i])), [stock]);
  const lines = bill.lines.filter((l) => !stock || items.has(l.item_id)).map((l) => ({ ...l, item: items.get(l.item_id) }));
  const picked = new Map(lines.map((l) => [l.item_id, Number(l.qty) || 0]));
  const walkIn = customers?.find((c) => c.code === config.walkInCustomer); const customer = customers?.find((c) => c.id === bill.customer_id);
  const autoBook = bookFor(books, customer); const book = bill.book === 'auto' ? autoBook : books?.find((b) => b.id === bill.book);
  const isReturn = bill.type === 'return'; const isOrder = bill.type === 'order'; const mode = isReturn ? 'return' : bill.ship ? 'delivery' : settings.mode;
  const sum = totals(bill, lines, config); const checkStock = !isOrder && !config.allowNegativeStock;
  const short = checkStock && lines.some((l) => l.item && Number(l.qty) > l.item.qty);
  const noAddress = bill.ship && !(bill.ship.recipient.trim() && bill.ship.phone.trim() && bill.ship.address.trim());
  const ready = lines.length > 0 && !short && !noAddress && lines.every((l) => Number(l.qty) > 0) && Boolean(customer ?? walkIn);
  const patch = (fn) => setBills((all) => all.map((b) => b.key === bill.key ? { ...b, ...fn(b) } : b));
  const setLine = (id, change) => patch((b) => ({ lines: b.lines.map((l) => l.item_id === id ? { ...l, ...change } : l) }));
  const remove = (id) => patch((b) => ({ lines: b.lines.filter((l) => l.item_id !== id) }));
  const canPick = (i) => !isReturn && (i.qty > 0 || !checkStock); const priceOf = (i) => bookPrice(i, book, config.priceRounding);
  function add(item) {
    if (step !== 'cart') { setStep('cart'); setDone(null); }
    patch((b) => ({ lines: b.lines.some((l) => l.item_id === item.id) ? b.lines.map((l) => l.item_id === item.id ? { ...l, qty: (Number(l.qty) || 0) + 1 } : l)
      : [...b.lines, { item_id: item.id, qty: 1, note: '', ...linePrice(item, book, customer, config) }] }));
  }
  // Prices follow the customer and the price book; a price typed by hand stays.
  const reprice = (list, b, c) => list.map((l) => l.fixed || !items.has(l.item_id) ? l : { ...l, ...linePrice(items.get(l.item_id), b, c, config) });
  const shipTo = (c, old) => ({ carrier: '', tracking: '', packages: 1, cost: 0, note: '', cod: true, ...old, recipient: c?.contact || (c?.id === walkIn?.id ? '' : c?.name) || '', phone: c?.phone ?? '', address: c?.address ?? '' });
  function setCustomer(id, list = customers) {
    const c = list.find((x) => x.id === id);
    patch((b) => ({ customer_id: id, lines: reprice(b.lines, b.book === 'auto' ? bookFor(books, c) : book, c), ...(b.ship && { ship: shipTo(c, b.ship) }) }));
  }
  const setBook = (id) => patch((b) => ({ book: id, lines: reprice(b.lines, id === 'auto' ? autoBook : books.find((x) => x.id === id), customer) }));
  function setMode(m) {
    if (m === 'delivery') patch((b) => ({ type: 'sale', ship: b.ship ?? shipTo(customer) })); else { patch(() => ({ ship: null, fee: bill.order ? bill.fee : 0 })); setSettings({ ...settings, mode: m }); }
  }

  const open = (key) => { setCurrent(key); setStep('cart'); setDone(null); };
  function addBill(type, more) {
    if (bills.length >= MAX_BILLS) { toast(`Tối đa ${MAX_BILLS} phiếu cùng lúc, đóng bớt trước đã.`, 'error'); return; }
    const spare = bills.length === 1 && bills[0].type === 'sale' && !bills[0].lines.length && !bills[0].customer_id && more; // an untouched tab gives way
    const b = blank(spare ? [] : bills, type, more); setBills(spare ? [b] : [...bills, b]); open(b.key); setDialog('');
  }
  function openOrder(d) {
    const there = bills.find((b) => b.type !== 'return' && b.order?.id === d.id); if (there) { open(there.key); setDialog(''); return; }
    if (d.deliveries.length || !['draft', 'confirmed'].includes(d.status)) { toast('Đơn đã xuất kho một phần, xử lý tiếp ở trang quản lý.', 'error'); return; }
    addBill('sale', { ...fromOrder(d), wh: d.warehouse_id }); // the tab keeps the order's warehouse, other tabs stay on the till's own
  }
  function openReturn(d) {
    const there = bills.find((b) => b.type === 'return' && b.order.id === d.id); if (there) { open(there.key); setDialog(''); return; }
    addBill('return', { order: { id: d.id, number: d.number }, wh: d.warehouse_id, back: {} });
  }
  function closeBill(key) { const rest = bills.filter((b) => b.key !== key); const list = rest.length ? rest : [blank([])]; setBills(list); if (key === bill.key) open(list.at(-1).key); }
  const askClose = (b) => { if (!(b.lines.length || Object.values(b.back ?? {}).some(Number)) || window.confirm(`Đóng ${billName(b)}? ${b.order ? 'Chứng từ gốc vẫn giữ nguyên.' : 'Hàng đã chọn sẽ mất.'}`)) closeBill(b.key); };
  useEffect(() => { // links from the management pages
    const query = new URLSearchParams(window.location.search); const [kind, id] = [...query].find(([k]) => ['order', 'return'].includes(k)) ?? [];
    if (!id) return; window.history.replaceState({}, '', '/pos');
    api('/api/orders/' + id).then(kind === 'order' ? openOrder : openReturn).catch((e) => toast(e.message, 'error'));
  }, []);

  const clearBill = () => patch(() => ({ lines: [], back: {}, discount: 0, customer_id: '', note: '', ship: null, order: isReturn ? bill.order : null })); // a reload must not offer the same bill again
  async function pay(payment, cash) {
    const who = customer ?? walkIn; const at = new Date().toISOString(); const o = bill.order;
    const doc = await api('/api/orders' + (o ? '/' + o.id : ''), o ? 'PUT' : 'POST', { action: isOrder ? 'confirm' : 'deliver', customer_id: who.id, warehouse_id: warehouse.id, salesperson: staff, book_id: book?.id ?? '', note: bill.note,
      channel: o ? o.channel : config.channels[0] ?? '', address: bill.ship?.address ?? o?.address ?? who.address, ...(o && { occurred_at: o.occurred_at, term_days: o.term_days }), delivered_at: at, expected_at: bill.expected_at,
      discount: sum.discount, tax_rate: sum.rate, fee: bill.fee, lines: lines.map(({ item_id, qty, unit_price, discount_pct, note }) => ({ item_id, qty, unit_price, discount_pct: Number(discount_pct) || 0, note: note ?? '' })),
      ...(payment.amount > 0 && { pay: payment }), ...(bill.ship && { ship: { ...bill.ship, packages: Number(bill.ship.packages) || 1, cod: bill.ship.cod ? sum.due - payment.amount : 0 } }) });
    const ship = doc.shipments[0]; const paper = <Till doc={doc} cash={o?.paid ? null : cash} config={config} />;
    setDone({ title: isOrder ? `Đã đặt hàng ${doc.number}` : ship ? `Đã tạo vận đơn ${ship.number}` : `Đã bán ${doc.number}`,
      big: cash.change > 0 ? ['Tiền thối', cash.change] : ship?.cod_pending ? ['Thu hộ khi giao', ship.cod_pending] : doc.remaining > 0 ? [isOrder ? 'Còn phải trả' : 'Khách còn nợ', doc.remaining] : ['Đã thu', doc.paid],
      buttons: [[isOrder ? 'In phiếu đặt hàng' : 'In hóa đơn', () => print(paper)], ...(isOrder || ship ? [['In phiếu nhặt hàng', () => print(<PickSlip doc={doc} config={config} />)]] : [])] });
    setStep('done'); clearBill(); reloadStock(); reloadCustomers(); if (settings.autoPrint) print(paper);
  }
  function returned(r) {
    const paper = <ReturnSlip doc={r} config={config} />;
    setDone({ title: `Đã nhận trả hàng ${r.number}`, big: r.pending > 0 ? ['Còn phải hoàn khách', r.pending] : r.refunded > 0 ? ['Đã hoàn khách', r.refunded] : ['Đã trừ vào nợ', r.total], buttons: [['In phiếu trả hàng', () => print(paper)]] });
    setStep('done'); clearBill(); reloadStock(); reloadCustomers(); if (settings.autoPrint) print(paper);
  }
  function next() { closeBill(bill.key); setCartOpen(false); setTimeout(() => search.current?.focus()); }
  const draftDoc = () => ({ number: billName(bill), occurred_at: new Date().toISOString(), customer: customer ?? walkIn, salesperson: staff, warehouse_name: warehouse?.name, note: bill.note, ...sum, tax_rate: sum.rate, fee: bill.fee, paid: 0,
    lines: lines.map((l) => ({ ...l, code: l.item?.code, name: l.item?.name ?? '', unit: l.item?.unit, amount: lineAmount(l) })) });

  const keys = useRef(); keys.current = { F3: () => { search.current?.focus(); search.current?.click(); search.current?.select(); }, F4: () => { setCartOpen(true); const focus = () => document.getElementById('pos-customer')?.focus(); focus(); if (document.activeElement?.id !== 'pos-customer') setTimeout(focus, 30); }, F6: () => addBill('sale'),
    F9: () => { if (step !== 'cart') return; setCartOpen(true); if (isReturn) returnNow.current?.(); else if (ready) setStep('pay'); } };
  useEffect(() => {
    const on = (e) => { if (keys.current[e.key] && !document.body.classList.contains('modal-open')) { e.preventDefault(); keys.current[e.key](); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);

  const quick = <QuickPick items={stock} picked={picked} canPick={canPick} priceOf={priceOf} onAdd={add} showStock={settings.stock} config={config} />;
  const closeSide = <button className="icon-btn only-small" aria-label="Đóng giỏ hàng" onClick={() => setCartOpen(false)}><Icon name="close" /></button>;
  const staffSelect = <select aria-label="Nhân viên bán" value={staff} onChange={(e) => setStaff(e.target.value)}><option value="">Nhân viên</option>{config.salespeople.map((s) => <option key={s}>{s}</option>)}</select>;
  const payKind = isOrder ? 'order' : bill.ship?.cod ? 'cod' : 'sale'; const hasLines = lines.length > 0;

  return <div className={'pos mode-' + mode + (cartOpen ? ' cart-open' : '')}>
    <header className="pos-top">
      <GoodsSearch inputRef={search} items={stock} picked={picked} canPick={canPick} priceOf={priceOf} onAdd={add} multi={settings.multiPick} off={isReturn} config={config} toast={toast} />
      <div className="bill-tabs"><div role="tablist" aria-label="Phiếu đang mở">{bills.map((b) => <span key={b.key} className={'bill-tab ' + b.type + (b.key === bill.key ? ' on' : '')}><button role="tab" aria-selected={b.key === bill.key} onClick={() => open(b.key)}>{billName(b)}{b.lines.length > 0 && <i>{b.lines.length}</i>}</button>
        {(bills.length > 1 || b.lines.length > 0 || b.order) && <button aria-label={`Đóng ${billName(b)}`} onClick={() => askClose(b)}><Icon name="close" size={14} /></button>}</span>)}</div>
        <AddTab full={bills.length >= MAX_BILLS} onNew={(type) => addBill(type)} onReturn={() => setDialog('pick-return')} /></div>
      {active.length > 1 && <select className="pos-wh" aria-label={config.labels.warehouse} value={warehouse?.id} onChange={(e) => bill.order ? patch(() => ({ wh: e.target.value })) : setWh(e.target.value)}>{active.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}
      <Burger groups={[
        [['order', 'Hóa đơn gần đây', () => setDialog('invoice')], ['clock', 'Đơn đặt hàng chờ giao', () => setDialog('order')], ['truck', 'Vận đơn gần đây', () => setDialog('shipment')], ['undo', 'Khách trả hàng', () => setDialog('pick-return')]],
        [['print', 'In phiếu tạm tính', () => print(<Till draft doc={draftDoc()} config={config} />), '', !hasLines], ['box', 'In phiếu nhặt hàng', () => print(<PickSlip doc={draftDoc()} config={config} />), '', !hasLines]],
        [['sliders', 'Tùy chọn hiển thị', () => setDialog('options')], ['keyboard', 'Phím tắt', () => setDialog('keys')]],
        [['home', 'Về quản lý', () => navigate('/')]]]} />
    </header>

    {isReturn && step === 'cart' ? <ReturnPane key={bill.key} bill={bill} patch={patch} config={config} warehouse={warehouse} staff={staff} payRef={returnNow} onDone={returned} aside={<div className="side-top"><b>Hoàn tiền</b>{staffSelect}{closeSide}</div>} />
      : <><section className="pos-main" aria-label="Giỏ hàng">
        {error && <p className="form-error">{error}</p>}
        <div className="pos-lines">{!isReturn && <Lines lines={lines} config={config} settings={settings} onSet={setLine} onRemove={remove} checkStock={checkStock} />}{narrow && step === 'cart' && quick}</div>
        {!isReturn && <footer className="pos-foot"><label className="order-note"><Icon name="note" /><input value={bill.note} maxLength={1000} placeholder="Ghi chú đơn hàng" aria-label="Ghi chú đơn hàng" onChange={(e) => patch(() => ({ note: e.target.value }))} /></label>
          <div className="choice" role="group" aria-label="Kiểu bán">{[['quick', 'Bán nhanh', 'bolt'], ['normal', 'Bán thường', 'cart'], ['delivery', 'Bán giao hàng', 'truck']].map(([k, l, icon]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}><Icon name={icon} size={17} />{l}</button>)}</div></footer>}
      </section>
      <aside className="pos-cart" aria-label="Thanh toán">
        {step === 'pay' ? <Pay config={config} kind={payKind} due={sum.due} customer={customer} walkIn={!customer || customer.id === walkIn?.id} autoPrint={settings.autoPrint} onAutoPrint={(v) => setSettings({ ...settings, autoPrint: v })} onClose={() => setStep('cart')} onPay={pay} />
          : step === 'done' && done ? <Done {...done} onNext={next} /> : <>
          <div className="side-top">{bill.order ? <b>Đơn {bill.order.number}</b> : <div className="choice" role="group" aria-label="Loại phiếu">{[['sale', 'Hóa đơn'], ['order', 'Đặt hàng']].map(([k, l]) => <button key={k} aria-pressed={bill.type === k} onClick={() => patch((b) => ({ type: k, n: b.type === k ? b.n : blank(bills, k).n, ship: k === 'order' ? null : b.ship }))}>{l}</button>)}</div>}{staffSelect}{closeSide}</div>
          {bill.ship ? <ShipForm ship={bill.ship} config={config} due={sum.due} onChange={(ship) => patch(() => ({ ship }))} /> : mode === 'normal' && !narrow ? quick : <div className="side-fill" />}
          <div className="cart-customer"><Icon name="person" /><Combo id="pos-customer" label={config.labels.customer} value={bill.customer_id} placeholder={walkIn ? `${walkIn.name} (F4)` : 'Chọn khách (F4)'} onPick={setCustomer}
            options={[...(walkIn ? [{ id: '', label: walkIn.name, sub: '' }] : []), ...(customers ?? []).filter((c) => c.active && c.id !== walkIn?.id).map((c) => ({ id: c.id, label: c.name, sub: c.phone }))]} />
            <button className="icon-btn" aria-label="Thêm khách hàng" onClick={() => setDialog('customer')}><Icon name="plus" size={18} /></button></div>
          {(books?.length > 0 || customer?.receivable > 0) && <div className="cart-extra">{books?.length > 0 && <label><Icon name="tag" size={16} /><select aria-label="Bảng giá" value={bill.book} onChange={(e) => setBook(e.target.value)}>
              <option value="auto">{autoBook ? autoBook.name : 'Giá bán chung'}</option>{autoBook && <option value="none">Giá bán chung</option>}{books.filter((b) => b.running && b.id !== autoBook?.id).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
            {customer?.receivable > 0 && <span className={customer.overdue ? 'text-danger' : ''}>Đang nợ {fmtMoney(customer.receivable)}</span>}</div>}
          <footer className="cart-foot">
            <div><span>Tiền hàng <span className="muted">({fmtQty(sum.count)})</span></span><span>{fmtMoney(sum.subtotal)}</span></div>
            <div><label htmlFor="pos-discount">Giảm giá</label><span className="with-unit"><MoneyInput id="pos-discount" placeholder="0" value={bill.discount} onChange={(v) => patch((b) => ({ discount: b.unit === '%' ? Math.min(100, v) : v }))} />
              <button type="button" aria-label={`Đổi sang giảm theo ${bill.unit === '%' ? 'số tiền' : 'phần trăm'}`} onClick={() => patch((b) => ({ unit: b.unit === '%' ? 'đ' : '%', discount: 0 }))}>{bill.unit === '%' ? '%' : config.currency.symbol}</button></span></div>
            {config.taxRates.length > 1 && <div><label>VAT <select className="tax" aria-label="Thuế suất VAT" value={sum.rate} onChange={(e) => patch(() => ({ tax: Number(e.target.value) }))}>{config.taxRates.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label><span>{fmtMoney(sum.tax)}</span></div>}
            {(bill.ship || isOrder || bill.fee > 0) && <div><label htmlFor="pos-fee">{config.labels.fee}</label><MoneyInput id="pos-fee" placeholder="0" value={bill.fee} onChange={(v) => patch(() => ({ fee: v }))} /></div>}
            {isOrder && <div><label htmlFor="pos-expected">Hẹn giao</label><input id="pos-expected" type="date" value={bill.expected_at} onChange={(e) => patch(() => ({ expected_at: e.target.value }))} /></div>}
            {bill.order?.paid > 0 && <div><span>Khách đã trả</span><span>−{fmtMoney(bill.order.paid)}</span></div>}
            {noAddress && hasLines && <p className="notice">Nhập người nhận, điện thoại và địa chỉ giao.</p>}
            <button className="pos-cta split" disabled={!ready} onClick={() => setStep('pay')}><span>{isOrder ? 'Đặt hàng' : bill.ship ? 'Giao hàng' : 'Thanh toán'} <kbd>F9</kbd></span><strong>{fmtMoney(sum.due)}</strong></button>
          </footer></>}
      </aside></>}
    <button className="pos-bar" disabled={!hasLines && !isReturn} onClick={() => setCartOpen(true)}><span>{isReturn ? 'Hoàn tiền trả hàng' : isOrder ? 'Đặt hàng' : 'Thanh toán'}{!isReturn && ` · ${fmtQty(sum.count)} món`}</span>{!isReturn && <strong>{fmtMoney(sum.due)}</strong>}</button>

    {dialog === 'customer' && <CustomerForm config={config} onClose={() => setDialog('')} onSaved={async (id) => { setDialog(''); const list = await api('/api/customers'); reloadCustomers(); setCustomer(id, list); }} />}
    {['invoice', 'order', 'shipment', 'pick-return'].includes(dialog) && <Recent first={dialog === 'pick-return' ? 'invoice' : dialog} returning={dialog === 'pick-return'} config={config} onClose={() => setDialog('')} onReturn={openReturn} onProcess={openOrder} onPrint={(d) => print(<Till doc={d} config={config} />)} />}
    {dialog === 'options' && <Options settings={settings} onChange={setSettings} onClose={() => setDialog('')} />}
    {dialog === 'keys' && <Shortcuts onClose={() => setDialog('')} />}
    {slip}
  </div>;
}
