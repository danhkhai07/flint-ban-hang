import React, { useEffect, useRef, useState } from 'react';
import { fmtMoney } from '../lib.js';
import { MoneyInput } from '../ui.jsx';
import { Icon } from '../icons.jsx';

// Likely notes a customer hands over: rounded up to common denominations.
const cashOptions = (total) => [...new Set([10e3, 50e3, 100e3, 200e3, 500e3].map((s) => Math.ceil(total / s) * s))].filter((v) => v > total).sort((a, b) => a - b).slice(0, 3);

// What the customer pays now. kind: sale (the rest becomes debt), cod (the rest is collected on delivery), order (deposit)
export function payState(bill, due, kind, customer, isWalkIn, config) {
  const cashMethod = config.paymentMethods[0]; const method = bill.method || cashMethod; const cash = method === cashMethod;
  const debt = kind === 'sale' && method === 'debt'; const given = debt ? 0 : bill.given ?? (kind === 'sale' ? due : 0);
  const amount = Math.min(given, due); const owed = due - amount; const after = (customer?.receivable ?? 0) + owed;
  return { method: debt ? cashMethod : method, picked: method, cash, debt, given, amount, owed, change: cash ? Math.max(0, given - due) : 0, blocked: kind === 'sale' && owed > 0 && isWalkIn,
    over: kind !== 'order' && owed > 0 && customer?.credit_limit > 0 && config.creditLimit !== 'off' && after > customer.credit_limit ? after : 0 };
}

export function Pay({ pay, due, kind, config, isWalkIn, customer, onChange }) {
  const [chips, setChips] = useState(false); // opened by focus and then left open: hiding them on blur would move the button away from under the click
  const methods = [...config.paymentMethods.map((m) => [m, m]), ...(kind === 'sale' && !isWalkIn ? [['debt', 'Ghi nợ']] : [])];
  return <div className="pay">
    <div className="choice" role="group" aria-label="Hình thức thanh toán">{methods.map(([k, l]) => <button type="button" key={k} aria-pressed={pay.picked === k} onClick={() => onChange({ method: k, given: kind === 'sale' ? null : pay.given })}>{l}</button>)}</div>
    {!pay.debt && <div className="given"><label htmlFor="pos-given">{kind === 'order' ? 'Đặt cọc' : kind === 'cod' ? 'Trả trước' : pay.cash ? 'Khách đưa' : 'Đã nhận'}</label>
      <MoneyInput id="pos-given" placeholder={kind === 'sale' ? fmtMoney(due) : '0'} value={kind === 'sale' && pay.given === due ? 0 : pay.given} onFocus={(e) => { setChips(true); e.target.select(); }} onChange={(v) => onChange({ given: v || (kind === 'sale' ? null : 0) })} />
      {chips && pay.cash && kind === 'sale' && <div className="given-chips">{cashOptions(due).map((v) => <button type="button" key={v} onClick={() => onChange({ given: v })}>{fmtMoney(v)}</button>)}</div>}
      {chips && kind === 'order' && <div className="given-chips">{[.3, .5, 1].map((p) => <button type="button" key={p} onClick={() => onChange({ given: Math.round(due * p / 1000) * 1000 })}>{p === 1 ? 'Trả đủ' : `${p * 100}%`}</button>)}</div>}</div>}
    {pay.change > 0 && <div className="pay-line"><span>Tiền thối</span><b>{fmtMoney(pay.change)}</b></div>}
    {pay.owed > 0 && <div className={'pay-line' + (kind === 'sale' ? ' owed' : '')}><span>{{ sale: 'Ghi nợ', cod: 'Thu hộ khi giao', order: 'Còn phải trả' }[kind]}</span><b>{fmtMoney(pay.owed)}</b></div>}
    {pay.blocked && <p className="notice">Chọn khách để ghi nợ phần còn thiếu.</p>}
    {pay.over > 0 && <p className="notice">Khách sẽ nợ {fmtMoney(pay.over)}, vượt hạn mức {fmtMoney(customer.credit_limit)}.</p>}
  </div>;
}

// title, big = [label, amount], buttons = [[label, onClick]]
export function Done({ title, big, buttons, onNext }) {
  const next = useRef(null); useEffect(() => { next.current?.focus(); }, []);
  return <div className="pos-done"><span className="done-mark"><Icon name="check" size={30} /></span><h2>{title}</h2>
    <p>{big[0]}</p><strong>{fmtMoney(big[1])}</strong>
    <div>{buttons.map(([label, onClick]) => <button key={label} className="button" onClick={onClick}>{label}</button>)}</div>
    <button className="pos-cta" ref={next} onClick={onNext}>Khách tiếp theo</button></div>;
}
