import React, { useState } from 'react';
import { fmtMoney, fmtQty, qtyStep, lineAmount } from '../lib.js';
import { MoneyInput, Photo } from '../ui.jsx';
import { Icon } from '../icons.jsx';

export function Stepper({ value, onChange, onZero, max, label, invalid }) {
  const n = Number(value) || 0;
  return <div className={'stepper' + (invalid ? ' invalid' : '')}><button type="button" aria-label={'Bớt ' + label} onClick={() => n > 1 ? onChange(n - 1) : onZero ? onZero() : onChange(0)}>−</button>
    <input type="number" min="0" max={max} step={qtyStep()} value={value} aria-label={'Số lượng ' + label} onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />
    <button type="button" aria-label={'Thêm ' + label} disabled={max !== undefined && n >= max} onClick={() => onChange(max === undefined ? n + 1 : Math.min(max, n + 1))}>+</button></div>;
}

export default function Lines({ lines, config, settings, onSet, onRemove, checkStock }) {
  const [noting, setNoting] = useState('');
  if (!lines.length) return <div className="cart-empty"><Icon name="cart" size={38} /><p>Tìm hàng ở ô phía trên, quét mã vạch hoặc bấm vào thẻ hàng</p></div>;
  const shown = settings.newestFirst ? [...lines].reverse() : lines;
  return <div className="cart-table" role="table" aria-label="Hàng trong hóa đơn">
    <div className="cart-row head" role="row">{['Hàng', 'Số lượng', 'Đơn giá', 'Giảm %', 'Thành tiền', ''].map((h) => <span key={h} role="columnheader">{h}</span>)}</div>
    {shown.map((l) => { const i = l.item; const name = i?.name ?? '…'; const over = i && Number(l.qty) > i.qty; const list = i && l.unit_price !== i.price; return <div key={l.item_id} className="cart-row" role="row">
      <div className="cart-item" role="cell">{settings.photos && <Photo item={i} config={config} />}<div><b>{name}</b>
        <small>{i?.code}{i && <span className={over ? 'text-danger' : ''}> · {over ? (checkStock ? 'chỉ còn' : 'thiếu hàng, còn') : 'còn'} {fmtQty(i.qty)} {i.unit}</span>}{list && <> · giá gốc {fmtMoney(i.price)}</>}</small>
        {noting === l.item_id || l.note ? <input className="line-note" value={l.note ?? ''} autoFocus={noting === l.item_id} placeholder="Ghi chú cho dòng này" aria-label={'Ghi chú ' + name} maxLength={300} onChange={(e) => onSet(l.item_id, { note: e.target.value })} onBlur={() => setNoting('')} />
          : <button type="button" className="linkish add-note" onClick={() => setNoting(l.item_id)}>Thêm ghi chú</button>}</div></div>
      <div role="cell"><Stepper value={l.qty} label={name} invalid={over && checkStock} onChange={(qty) => onSet(l.item_id, { qty })} onZero={() => onRemove(l.item_id)} /></div>
      <div role="cell"><MoneyInput className="cell-input" value={l.unit_price} aria-label={'Đơn giá ' + name} onFocus={(e) => e.target.select()} onChange={(v) => onSet(l.item_id, { unit_price: v, fixed: true })} /></div>
      <div role="cell"><input className="cell-input pct" type="number" min="0" max="100" step="0.5" value={l.discount_pct} aria-label={'Giảm giá % ' + name} onFocus={(e) => e.target.select()} onChange={(e) => onSet(l.item_id, { discount_pct: e.target.value, fixed: true })} /></div>
      <b className="num" role="cell">{fmtMoney(lineAmount(l))}</b>
      <div role="cell"><button type="button" className="icon-btn" aria-label={'Bỏ ' + name} onClick={() => onRemove(l.item_id)}><Icon name="trash" size={18} /></button></div></div>; })}
  </div>;
}
