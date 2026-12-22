import React, { useEffect, useRef, useState } from 'react';
import { fmtMoney } from '../lib.js';
import { MoneyInput } from '../ui.jsx';
import { Icon } from '../icons.jsx';

// Likely notes a customer hands over: the exact sum, then rounded up to common denominations.
const cashOptions = (total) => [...new Set([total, ...[10e3, 50e3, 100e3, 200e3, 500e3].map((s) => Math.ceil(total / s) * s)])].sort((a, b) => a - b).slice(0, 4);

// kind: sale (rest becomes debt), cod (rest is collected on delivery), order (deposit)
export function Pay({ config, kind, due, customer, walkIn, autoPrint, onAutoPrint, onClose, onPay }) {
  const prepay = kind !== 'sale'; const cashMethod = config.paymentMethods[0];
  const [method, setMethod] = useState(cashMethod); const [given, setGiven] = useState(prepay ? 0 : due);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const cash = method === cashMethod; const change = Math.max(0, given - due); const owed = Math.max(0, due - given); const debt = (customer?.receivable ?? 0) + owed;
  const blocked = kind === 'sale' && owed > 0 && walkIn; const over = kind !== 'order' && owed > 0 && customer?.credit_limit > 0 && config.creditLimit !== 'off' && debt > customer.credit_limit;
  async function submit(e) {
    e.preventDefault(); if (busy || blocked) return;
    setBusy(true); setError('');
    try { await onPay({ method, amount: Math.min(given, due) }, { given: cash ? given : 0, change: cash ? change : 0 }); } catch (x) { setError(x.message); setBusy(false); }
  }
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  return <form className="pos-pay" onSubmit={submit} aria-label="Thanh toán">
    <header><button type="button" className="icon-btn" aria-label="Quay lại giỏ hàng" onClick={onClose}><Icon name="back" /></button><h2>{{ sale: 'Thanh toán', cod: 'Giao hàng', order: 'Đặt hàng' }[kind]}</h2></header>
    <div className="pay-due"><span>{kind === 'order' ? 'Giá trị đơn' : 'Khách cần trả'}</span><strong>{fmtMoney(due)}</strong></div>
    <div className="choice" role="group" aria-label="Hình thức">{config.paymentMethods.map((m) => <button type="button" key={m} aria-pressed={m === method} onClick={() => { setMethod(m); if (!prepay) setGiven(due); }}>{m}</button>)}</div>
    <label className="pay-given"><span>{kind === 'order' ? 'Khách đặt cọc' : prepay ? 'Khách trả trước' : cash ? 'Khách đưa' : 'Số tiền nhận'}</span><MoneyInput autoFocus placeholder="0" value={given} onFocus={(e) => e.target.select()} onChange={setGiven} /></label>
    {cash && !prepay && due > 0 && <div className="quick-cash">{cashOptions(due).map((v) => <button type="button" key={v} aria-pressed={v === given} onClick={() => setGiven(v)}>{fmtMoney(v)}</button>)}</div>}
    {prepay && due > 0 && <div className="quick-cash">{[[0, 'Chưa trả'], [Math.round(due * .3 / 1000) * 1000, 'Trả 30%'], [Math.round(due * .5 / 1000) * 1000, 'Trả 50%'], [due, 'Trả đủ']].map(([v, l]) => <button type="button" key={l} aria-pressed={v === given} onClick={() => setGiven(v)}>{l}</button>)}</div>}
    {config.company.bank && method === config.paymentMethods[1] && <p className="muted">{config.company.bank}</p>}
    <label className="check"><input type="checkbox" checked={autoPrint} onChange={(e) => onAutoPrint(e.target.checked)} />Tự in phiếu sau khi hoàn tất</label>
    <div className={'pay-result' + (owed && kind === 'sale' ? ' owed' : '')}><span>{!owed ? 'Tiền thối' : { sale: 'Ghi nợ', cod: 'Thu hộ khi giao', order: 'Còn phải trả' }[kind]}</span><strong>{fmtMoney(owed || change)}</strong></div>
    {blocked && <p className="notice">Chọn tên khách để ghi nợ.</p>}
    {over && <p className="notice">Khách sẽ nợ {fmtMoney(debt)}, vượt hạn mức {fmtMoney(customer.credit_limit)}.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="pos-cta" disabled={busy || blocked}>Hoàn tất <kbd>Enter</kbd></button>
  </form>;
}

// title, big = [label, amount], buttons = [[label, onClick]]
export function Done({ title, big, buttons, onNext }) {
  const next = useRef(null); useEffect(() => { next.current?.focus(); }, []);
  return <div className="pos-done"><span className="done-mark"><Icon name="check" size={30} /></span><h2>{title}</h2>
    <div className="pay-due"><span>{big[0]}</span><strong>{fmtMoney(big[1])}</strong></div>
    {buttons.map(([label, onClick]) => <button key={label} className="button" onClick={onClick}>{label}</button>)}
    <button className="pos-cta" ref={next} onClick={onNext}>Khách tiếp theo <kbd>Enter</kbd></button></div>;
}
