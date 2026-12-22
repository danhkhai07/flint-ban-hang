import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, useApi, fmtMoney, fmtQty, normalize, qtyStep } from '../lib.js';
import { Combo, Link, MoneyInput } from '../ui.jsx';
import { Icon } from '../icons.jsx';
import { Till } from '../print.jsx';
import { CustomerForm } from './Customers.jsx';

const blank = (n) => ({ key: crypto.randomUUID(), n, customer_id: '', lines: [], discount: 0 });
const amount = (l) => Math.round((Number(l.qty) || 0) * l.unit_price * (1 - (Number(l.discount_pct) || 0) / 100));
// Likely notes a customer hands over: the exact sum, then rounded up to common denominations.
const cashOptions = (total) => [...new Set([total, ...[10e3, 50e3, 100e3, 200e3, 500e3].map((s) => Math.ceil(total / s) * s)])].sort((a, b) => a - b).slice(0, 4);

function Pay({ config, total, customer, walkIn, onClose, onPay }) {
  const [method, setMethod] = useState(config.paymentMethods[0]); const [given, setGiven] = useState(total);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const cash = method === config.paymentMethods[0]; const change = Math.max(0, given - total); const owed = Math.max(0, total - given);
  const debt = (customer?.receivable ?? 0) + owed; const over = owed > 0 && customer?.credit_limit > 0 && config.creditLimit !== 'off' && debt > customer.credit_limit;
  async function submit(e) {
    e.preventDefault(); if (busy || (owed && walkIn)) return;
    setBusy(true); setError('');
    try { await onPay({ method, amount: Math.min(given, total) }, { given: cash ? given : 0, change: cash ? change : 0 }); } catch (x) { setError(x.message); setBusy(false); }
  }
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <form className="pos-pay" onSubmit={submit} aria-label="Thanh toán">
    <header><button type="button" className="icon-btn" aria-label="Quay lại giỏ hàng" onClick={onClose}><Icon name="back" /></button><h2>Thanh toán</h2></header>
    <div className="pay-due"><span>Khách cần trả</span><strong>{fmtMoney(total)}</strong></div>
    <div className="choice" role="group" aria-label="Hình thức">{config.paymentMethods.map((m) => <button type="button" key={m} aria-pressed={m === method} onClick={() => { setMethod(m); setGiven(total); }}>{m}</button>)}</div>
    <label className="pay-given"><span>{cash ? 'Khách đưa' : 'Số tiền nhận'}</span><MoneyInput autoFocus value={given} onFocus={(e) => e.target.select()} onChange={setGiven} /></label>
    {cash ? <div className="quick-cash">{cashOptions(total).map((v) => <button type="button" key={v} aria-pressed={v === given} onClick={() => setGiven(v)}>{fmtMoney(v)}</button>)}</div>
      : config.company.bank && method === config.paymentMethods[1] && <p className="muted">{config.company.bank}</p>}
    <div className={'pay-result' + (owed ? ' owed' : '')}><span>{owed ? 'Ghi nợ' : 'Tiền thối'}</span><strong>{fmtMoney(owed || change)}</strong></div>
    {owed > 0 && walkIn && <p className="notice">Chọn tên khách trong giỏ hàng để ghi nợ.</p>}
    {over && <p className="notice">Khách sẽ nợ {fmtMoney(debt)}, vượt hạn mức {fmtMoney(customer.credit_limit)}.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="pos-cta" disabled={busy || (owed > 0 && walkIn)}>Hoàn tất <kbd>Enter</kbd></button>
  </form>;
}

function Done({ sale, config, onNext }) {
  const next = useRef(null); useEffect(() => { next.current?.focus(); document.body.classList.add('till-open'); return () => document.body.classList.remove('till-open'); }, []);
  return <div className="pos-done"><span className="done-mark"><Icon name="check" size={30} /></span><h2>Đã bán {sale.doc.number}</h2>
    {sale.cash.change > 0 ? <div className="pay-due"><span>Tiền thối</span><strong>{fmtMoney(sale.cash.change)}</strong></div> : <div className="pay-due"><span>{sale.doc.remaining > 0 ? 'Khách còn nợ' : 'Đã thu'}</span><strong>{fmtMoney(sale.doc.remaining || sale.doc.paid)}</strong></div>}
    <button className="button" onClick={() => window.print()}>In hóa đơn</button>
    <button className="pos-cta" ref={next} onClick={onNext}>Khách tiếp theo <kbd>Enter</kbd></button>
    <div className="till-holder"><Till doc={sale.doc} cash={sale.cash} config={config} /></div></div>;
}

export default function Pos({ config, toast }) {
  const store = 'flint-pos:' + config.brand.name;
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(store)) ?? {}; } catch { return {}; } }, []);
  const [bills, setBills] = useState(saved.bills?.length ? saved.bills : [blank(1)]); const [current, setCurrent] = useState(saved.current ?? '');
  const [wh, setWh] = useState(saved.wh ?? ''); const [staff, setStaff] = useState(saved.staff ?? '');
  const [q, setQ] = useState(''); const [category, setCategory] = useState(''); const [step, setStep] = useState('cart'); const [sale, setSale] = useState(null);
  const [editing, setEditing] = useState(''); const [adding, setAdding] = useState(false); const [cartOpen, setCartOpen] = useState(false);
  const search = useRef(null);
  const { data: warehouses } = useApi('/api/warehouses'); const { data: customers, reload: reloadCustomers } = useApi('/api/customers');
  const active = (warehouses ?? []).filter((w) => w.active); const warehouse = active.find((w) => w.id === wh) ?? active[0];
  const { data: stock, reload: reloadStock, error } = useApi(warehouse ? '/api/sales/stock?warehouse=' + warehouse.id : null);
  const bill = bills.find((b) => b.key === current) ?? bills[0];
  useEffect(() => { try { localStorage.setItem(store, JSON.stringify({ bills, current, wh, staff })); } catch { /* storage is optional */ } }, [bills, current, wh, staff]);

  const items = useMemo(() => new Map((stock ?? []).map((i) => [i.id, i])), [stock]);
  const lines = bill.lines.filter((l) => !stock || items.has(l.item_id)).map((l) => ({ ...l, item: items.get(l.item_id) }));
  const walkIn = customers?.find((c) => c.code === config.walkInCustomer); const customer = customers?.find((c) => c.id === bill.customer_id);
  const groupPct = (c) => config.customerGroups.find((g) => g.id === c?.group_id)?.discount ?? 0;
  const subtotal = lines.reduce((s, l) => s + amount(l), 0); const discount = Math.min(bill.discount, subtotal);
  const tax = Math.round((subtotal - discount) * (config.defaultTaxRate ?? 0) / 100); const total = subtotal - discount + tax;
  const count = lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const short = !config.allowNegativeStock && lines.some((l) => l.item && Number(l.qty) > l.item.qty);
  const ready = lines.length > 0 && !short && lines.every((l) => Number(l.qty) > 0) && Boolean(customer ?? walkIn);
  const patch = (fn) => setBills((all) => all.map((b) => b.key === bill.key ? { ...b, ...fn(b) } : b));
  const setLine = (id, change) => patch((b) => ({ lines: b.lines.map((l) => l.item_id === id ? { ...l, ...change } : l) }));
  const remove = (id) => patch((b) => ({ lines: b.lines.filter((l) => l.item_id !== id) }));
  function add(item) {
    if (step !== 'cart') return;
    patch((b) => ({ lines: b.lines.some((l) => l.item_id === item.id) ? b.lines.map((l) => l.item_id === item.id ? { ...l, qty: (Number(l.qty) || 0) + 1 } : l)
      : [...b.lines, { item_id: item.id, qty: 1, unit_price: item.price, discount_pct: groupPct(customer) }] }));
  }
  function setCustomer(id, list = customers) {
    const before = groupPct(customer); const after = groupPct(list.find((c) => c.id === id));
    patch((b) => ({ customer_id: id, lines: b.lines.map((l) => Number(l.discount_pct) === before ? { ...l, discount_pct: after } : l) }));
  }
  const open = (key) => { setCurrent(key); setStep('cart'); setEditing(''); };
  function newBill() { const b = blank(Math.max(0, ...bills.map((x) => x.n)) + 1); setBills([...bills, b]); open(b.key); }
  function closeBill(key) { const rest = bills.filter((b) => b.key !== key); const list = rest.length ? rest : [blank(1)]; setBills(list); if (key === bill.key) open(list.at(-1).key); }
  async function pay(payment, cash) {
    const who = customer ?? walkIn;
    const doc = await api('/api/orders', 'POST', { action: 'deliver', customer_id: who.id, warehouse_id: warehouse.id, salesperson: staff, channel: config.channels[0] ?? '', discount, tax_rate: config.defaultTaxRate ?? 0, fee: 0,
      lines: bill.lines.map(({ item_id, qty, unit_price, discount_pct }) => ({ item_id, qty, unit_price, discount_pct: Number(discount_pct) || 0 })), ...(payment.amount > 0 && { pay: payment }) });
    setSale({ doc, cash }); setStep('done');
    patch(() => ({ lines: [], discount: 0, customer_id: '' })); // a reload must not offer the same bill again
    reloadStock(); reloadCustomers();
  }
  function next() { setSale(null); closeBill(bill.key); setCartOpen(false); setTimeout(() => search.current?.focus()); }

  const categories = [...new Set((stock ?? []).map((i) => i.category).filter(Boolean))];
  const found = (stock ?? []).filter((i) => (!category || i.category === category) && normalize(`${i.code} ${i.name} ${i.barcode}`).includes(normalize(q.trim())));
  function onEnter() { // a scanner types the code and sends Enter
    const k = q.trim().toLowerCase(); if (!k) return;
    const hit = (stock ?? []).find((i) => i.barcode.toLowerCase() === k || i.code.toLowerCase() === k) ?? (found.length === 1 ? found[0] : null);
    if (hit) { add(hit); setQ(''); } else toast(found.length ? 'Có nhiều mã khớp, hãy chọn trong danh sách.' : `Không tìm thấy "${q.trim()}".`);
  }
  const keys = useRef(); keys.current = { ready, step };
  useEffect(() => {
    const on = (e) => {
      if (e.key === 'F3') { e.preventDefault(); search.current?.focus(); search.current?.select(); }
      if (e.key === 'F9') { e.preventDefault(); if (keys.current.ready && keys.current.step === 'cart') { setStep('pay'); setCartOpen(true); } }
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);

  return <div className={'pos' + (cartOpen ? ' cart-open' : '')}>
    <header className="pos-top">
      <Link to="/" className="icon-btn" aria-label="Về trang quản lý"><Icon name="back" /></Link>
      <label className="pos-search"><Icon name="search" /><input ref={search} type="search" autoFocus value={q} placeholder="Tìm hàng hoặc quét mã vạch" aria-label="Tìm hàng hoặc quét mã vạch" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onEnter()} /><kbd>F3</kbd></label>
      <div className="pos-meta">
        {active.length > 1 && <select aria-label={config.labels.warehouse} value={warehouse?.id} onChange={(e) => setWh(e.target.value)}>{active.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}
        <select aria-label="Nhân viên bán" value={staff} onChange={(e) => setStaff(e.target.value)}><option value="">Nhân viên</option>{config.salespeople.map((s) => <option key={s}>{s}</option>)}</select>
      </div>
    </header>

    <section className="pos-goods" aria-label={config.labels.item}>
      <div className="pos-cats">{['', ...categories].map((c) => <button key={c} aria-pressed={c === category} onClick={() => setCategory(c)}>{c || 'Tất cả'}</button>)}</div>
      {error && <p className="form-error">{error}</p>}
      <div className="tiles">{found.map((i) => { const inCart = Number(bill.lines.find((l) => l.item_id === i.id)?.qty) || 0; const out = i.qty <= 0 && !config.allowNegativeStock; return <button key={i.id} className={'tile' + (inCart ? ' picked' : '')} disabled={out} onClick={() => add(i)}>
        <span className="tile-top"><Icon name={config.categoryIcons?.[i.category]} size={22} />{inCart > 0 && <b className="tile-qty">{fmtQty(inCart)}</b>}</span>
        <span className="tile-name">{i.name}</span>
        <span className="tile-foot"><b>{fmtMoney(i.price)}</b><small className={out ? 'text-danger' : i.low ? 'text-warn' : ''}>{out ? 'Hết hàng' : `${fmtQty(i.qty)} ${i.unit}`}</small></span></button>; })}</div>
      {stock && !found.length && <p className="empty">Không có {config.labels.itemShort} phù hợp.</p>}
    </section>

    <aside className="pos-cart" aria-label="Giỏ hàng">
      {step === 'pay' ? <Pay config={config} total={total} customer={customer} walkIn={!customer} onClose={() => setStep('cart')} onPay={pay} />
        : step === 'done' ? <Done sale={sale} config={config} onNext={next} /> : <>
        <div className="bill-tabs"><div role="tablist" aria-label="Hóa đơn đang mở">{bills.map((b) => <button key={b.key} role="tab" aria-selected={b.key === bill.key} onClick={() => open(b.key)}>Hóa đơn {b.n}</button>)}</div>
          <button className="icon-btn" aria-label="Thêm hóa đơn" onClick={newBill}><Icon name="plus" size={18} /></button>
          {(bills.length > 1 || lines.length > 0) && <button className="icon-btn" aria-label={`Xóa hóa đơn ${bill.n}`} onClick={() => (!lines.length || window.confirm(`Xóa hóa đơn ${bill.n}?`)) && closeBill(bill.key)}><Icon name="trash" size={18} /></button>}
          <button className="icon-btn only-small" aria-label="Đóng giỏ hàng" onClick={() => setCartOpen(false)}>✕</button></div>
        <div className="cart-customer"><Icon name="person" /><Combo label={config.labels.customer} value={bill.customer_id} placeholder={walkIn ? walkIn.name : 'Chọn khách'} onPick={setCustomer}
          options={[...(walkIn ? [{ id: '', label: walkIn.name, sub: '' }] : []), ...(customers ?? []).filter((c) => c.active && c.id !== walkIn?.id).map((c) => ({ id: c.id, label: c.name, sub: c.phone }))]} />
          <button className="icon-btn" aria-label="Thêm khách hàng" onClick={() => setAdding(true)}><Icon name="plus" size={18} /></button></div>
        {customer?.receivable > 0 && <p className="cart-debt">Đang nợ {fmtMoney(customer.receivable)}{customer.overdue > 0 && `, quá hạn ${fmtMoney(customer.overdue)}`}</p>}
        <ul className="cart-lines">{lines.map((l) => { const over = l.item && !config.allowNegativeStock && Number(l.qty) > l.item.qty; return <li key={l.item_id}>
          <div className="cart-line"><button className="cart-name" aria-expanded={editing === l.item_id} onClick={() => setEditing(editing === l.item_id ? '' : l.item_id)}><span>{l.item?.name}</span>
            <small>{fmtMoney(l.unit_price)}{Number(l.discount_pct) > 0 && ` −${fmtQty(Number(l.discount_pct))}%`}{over && <em> · chỉ còn {fmtQty(l.item.qty)}</em>}</small></button>
            <div className={'stepper' + (over ? ' invalid' : '')}><button aria-label={'Bớt ' + l.item?.name} onClick={() => Number(l.qty) > 1 ? setLine(l.item_id, { qty: Number(l.qty) - 1 }) : remove(l.item_id)}>−</button>
              <input type="number" min="0" step={qtyStep()} value={l.qty} aria-label={'Số lượng ' + l.item?.code} onFocus={(e) => e.target.select()} onChange={(e) => setLine(l.item_id, { qty: e.target.value })} />
              <button aria-label={'Thêm ' + l.item?.name} onClick={() => setLine(l.item_id, { qty: (Number(l.qty) || 0) + 1 })}>+</button></div>
            <b className="num">{fmtMoney(amount(l))}</b></div>
          {editing === l.item_id && <div className="cart-edit"><label>Đơn giá<MoneyInput value={l.unit_price} onChange={(v) => setLine(l.item_id, { unit_price: v })} /></label>
            <label>Chiết khấu %<input type="number" min="0" max="100" step="0.5" value={l.discount_pct} onChange={(e) => setLine(l.item_id, { discount_pct: e.target.value })} /></label><button className="button danger" onClick={() => remove(l.item_id)}>Bỏ món</button></div>}</li>; })}</ul>
        {!lines.length && <div className="cart-empty"><Icon name="cart" size={34} /><p>Chọn hàng để bắt đầu</p></div>}
        <footer className="cart-foot">
          <div><span>Tiền hàng <span className="muted">({fmtQty(count)})</span></span><span>{fmtMoney(subtotal)}</span></div>
          <div><label htmlFor="pos-discount">Giảm giá</label><MoneyInput id="pos-discount" placeholder="0" value={bill.discount} onChange={(v) => patch(() => ({ discount: v }))} /></div>
          {tax > 0 && <div><span>VAT {config.defaultTaxRate}%</span><span>{fmtMoney(tax)}</span></div>}
          <button className="pos-cta split" disabled={!ready} onClick={() => setStep('pay')}><span>Thanh toán <kbd>F9</kbd></span><strong>{fmtMoney(total)}</strong></button>
        </footer></>}
    </aside>
    <button className="pos-bar" disabled={!lines.length} onClick={() => setCartOpen(true)}><span>Giỏ hàng · {fmtQty(count)}</span><strong>{fmtMoney(total)}</strong></button>
    {adding && <CustomerForm config={config} onClose={() => setAdding(false)} onSaved={async (id) => { setAdding(false); const list = await api('/api/customers'); reloadCustomers(); setCustomer(id, list); }} />}
  </div>;
}
