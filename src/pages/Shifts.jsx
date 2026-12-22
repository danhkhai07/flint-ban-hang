import React, { useState } from 'react';
import { api, useApi, fmtMoney, fmtDateTime } from '../lib.js';
import { PageHead, Modal, Field, Empty, MoneyInput } from '../ui.jsx';
import { List, Person, State, Money } from '../list.jsx';

const Line = ({ label, children, strong }) => <div className={strong ? 'strong' : ''}><dt>{label}</dt><dd>{children}</dd></div>;
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtMoney(Math.abs(n));
export function ShiftFigures({ s, config }) {
  const cash = config.paymentMethods[0]; const difference = s.closed_at ? s.counted_cash - s.expected_cash : null;
  return <dl className="totals shift-figures"><Line label="Tiền đầu ca">{fmtMoney(s.opening_cash)}</Line><Line label={`Thu ${cash.toLowerCase()}`}>{signed(s.cash_in)}</Line>{s.cash_out > 0 && <Line label="Hoàn tiền mặt">−{fmtMoney(s.cash_out)}</Line>}
    {s.moves.map((m) => <Line key={m.id} label={m.reason}>{signed(m.kind === 'in' ? m.amount : -m.amount)}</Line>)}
    <Line label="Tiền mặt phải có" strong>{fmtMoney(s.expected)}</Line>
    {s.closed_at && <><Line label="Đếm được">{fmtMoney(s.counted_cash)}</Line><Line label="Chênh lệch"><span className={difference < 0 ? 'text-danger' : ''}>{difference ? signed(difference) : 'Khớp'}</span></Line></>}
    {s.methods.filter((m) => m.method !== cash).map((m) => <Line key={m.method} label={m.method}>{fmtMoney(m.amount)}</Line>)}</dl>;
}
function Form({ id, title, button, path, build, note, children, onClose, onSaved }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form={id} disabled={busy}>{button}</button></>}>
    <form id={id} className="form-grid" onSubmit={async (e) => { e.preventDefault(); e.stopPropagation(); setBusy(true); setError(''); try { onSaved(await api(path, 'POST', build())); } catch (x) { setError(x.message); setBusy(false); } }}>
      {note && <p className="wide muted">{note}</p>}{children}{error && <p className="form-error wide" role="alert">{error}</p>}</form></Modal>;
}
export function ShiftOpen({ note, onClose, onSaved }) {
  const [cash, setCash] = useState(0);
  return <Form id="shift-open" title="Mở ca" button="Mở ca" path="/api/shift/open" build={() => ({ opening_cash: cash })} note={note} onClose={onClose} onSaved={onSaved}><Field label="Tiền mặt có sẵn trong két" wide><MoneyInput autoFocus placeholder="0" value={cash} onChange={setCash} /></Field></Form>;
}
function CashMove({ onClose, onSaved }) {
  const [kind, setKind] = useState('out'); const [amount, setAmount] = useState(0); const [reason, setReason] = useState('');
  return <Form id="shift-move" title="Thu chi trong ca" button="Lưu" path="/api/shift/move" build={() => ({ kind, amount, reason })} onClose={onClose} onSaved={onSaved}>
    <div className="wide pills">{[['out', 'Lấy tiền ra'], ['in', 'Bỏ tiền vào']].map(([k, l]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
    <Field label="Số tiền"><MoneyInput autoFocus value={amount} onChange={setAmount} /></Field><Field label="Lý do"><input value={reason} maxLength={200} required onChange={(e) => setReason(e.target.value)} /></Field></Form>;
}
function Close({ s, config, onClose, onSaved }) {
  const [counted, setCounted] = useState(0); const [note, setNote] = useState(''); const gap = counted - s.expected;
  return <Form id="shift-close" title="Chốt ca" button="Chốt ca" path="/api/shift/close" build={() => ({ counted_cash: counted, note })} onClose={onClose} onSaved={onSaved}>
    <div className="wide"><ShiftFigures s={s} config={config} /></div>
    <Field label="Tiền mặt đếm được" hint={counted && gap ? `${gap > 0 ? 'Thừa' : 'Thiếu'} ${fmtMoney(Math.abs(gap))}` : counted ? 'Khớp với sổ' : ''}><MoneyInput autoFocus value={counted} onChange={setCounted} /></Field><Field label="Ghi chú"><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field></Form>;
}
// The till's own shift: open it, note cash in and out, count and close.
export function MyShift({ config, onClose, toast }) {
  const { data: s, error, reload } = useApi('/api/shift'); const [sub, setSub] = useState('');
  const saved = (text) => () => { setSub(''); reload(); toast(text); };
  return <><Modal title={s ? `Ca ${s.number}` : 'Ca làm việc'} onClose={onClose} footer={s ? <><button className="button" onClick={() => setSub('move')}>Thu chi trong ca</button><button className="button primary" onClick={() => setSub('close')}>Chốt ca</button></> : <button className="button primary" onClick={() => setSub('open')}>Mở ca</button>}>
    {error && <p className="form-error">{error}</p>}
    {s ? <><p className="muted">{s.user_name} mở ca lúc {fmtDateTime(s.opened_at)}, {s.count} phiếu thu chi.</p><ShiftFigures s={s} config={config} /></> : <Empty>Chưa mở ca. Mở ca để cuối ngày đối chiếu tiền trong két.</Empty>}</Modal>
    {sub === 'open' && <ShiftOpen onClose={() => setSub('')} onSaved={saved('Đã mở ca.')} />}{sub === 'move' && <CashMove onClose={() => setSub('')} onSaved={saved('Đã lưu.')} />}{sub === 'close' && <Close s={s} config={config} onClose={() => setSub('')} onSaved={saved('Đã chốt ca.')} />}</>;
}
export default function Shifts({ config }) {
  const { data, error } = useApi('/api/shifts'); const [open, setOpen] = useState(null);
  return <><PageHead title="Chốt ca" />
    <List name="l-shift" rows={data} error={error} onOpen={setOpen} columns={[
      { key: 'who', title: 'Nhân viên', at: 'main', cell: (s) => <Person name={s.user_name} sub={`${s.number} · ${fmtDateTime(s.opened_at)}`} /> },
      { key: 'state', title: 'Trạng thái', at: 'side', cell: (s) => s.closed_at ? <State tone="green">Đã chốt</State> : <State tone="blue">Đang mở</State> },
      { key: 'got', title: 'Đã thu', num: true, cell: (s) => <Money value={s.collected - s.refunded} quiet /> },
      { key: 'cash', title: 'Tiền mặt phải có', num: true, at: 'end', cell: (s) => <Money value={s.closed_at ? s.expected_cash : s.expected} /> },
      { key: 'gap', title: 'Chênh lệch', num: true, at: 'sub', cell: (s) => { const gap = s.closed_at ? s.counted_cash - s.expected_cash : null; return gap === null ? '' : gap ? <Money value={signed(gap)} quiet tone={gap < 0 ? 'text-danger' : 'text-warn'} /> : <span className="muted">Khớp</span>; } },
    ]} none={{ icon: 'money', title: 'Chưa có ca nào', note: 'Thu ngân mở ca từ nút menu ở trang bán tại quầy. Cuối ca đếm tiền rồi chốt, chênh lệch sẽ hiện ở đây.' }} />
    {open && <Modal title={`Ca ${open.number}`} onClose={() => setOpen(null)}><p className="muted">{open.user_name}, từ {fmtDateTime(open.opened_at)}{open.closed_at && ` đến ${fmtDateTime(open.closed_at)}`}</p><ShiftFigures s={open} config={config} />{open.note && <p>{open.note}</p>}</Modal>}</>;
}
