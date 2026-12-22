import React, { useEffect, useState } from 'react';
import { api, asset, hooks } from '../lib.js';
import { Field, Modal } from '../ui.jsx';
import { ShiftOpen } from './Shifts.jsx';

function Gate({ config, title, note, button, onSubmit, children }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  return <main className="login"><form onSubmit={async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(Object.fromEntries(new FormData(e.currentTarget))); } catch (x) { setError(x.message); setBusy(false); }
  }}>{config.brand.logo && <img src={asset(config.brand.logo)} alt="" height="38" />}<div><h1>{title}</h1>{note && <p className="muted">{note}</p>}</div>{children}
    {error && <p className="form-error" role="alert">{error}</p>}<button className="button primary" disabled={busy}>{button}</button></form></main>;
}
export const Login = ({ config, onDone }) => <Gate config={config} title={config.brand.name} button="Đăng nhập" onSubmit={async (v) => { await api('/api/login', 'POST', v); onDone(); }}>
  <Field label="Tên đăng nhập"><input name="username" required autoFocus autoComplete="username" autoCapitalize="none" /></Field>
  <Field label="Mật khẩu"><input type="password" name="password" required autoComplete="current-password" /></Field></Gate>;
export const Setup = ({ config, onDone }) => <Gate config={config} title="Thiết lập cửa hàng" note="Chỉ làm một lần, để tạo tài khoản chủ cửa hàng." button="Bắt đầu dùng" onSubmit={async (v) => { await api('/api/setup', 'POST', v); onDone(); }}>
  <Field label="Mã thiết lập" hint="In ở cửa sổ chạy máy chủ"><input name="code" required autoFocus autoComplete="off" autoCapitalize="none" /></Field>
  <Field label="Tên cửa hàng"><input name="shop" required maxLength={60} /></Field><Field label="Tên của bạn"><input name="name" required maxLength={60} autoComplete="name" /></Field>
  <Field label="Tên đăng nhập"><input name="username" required minLength={3} autoComplete="username" autoCapitalize="none" /></Field>
  <Field label="Mật khẩu" hint="Từ 8 ký tự"><input type="password" name="password" required minLength={8} autoComplete="new-password" /></Field></Gate>;

export function PasswordForm({ onClose, toast }) {
  const [error, setError] = useState('');
  return <Modal title="Đổi mật khẩu" onClose={onClose} footer={<><button className="button" onClick={onClose}>Bỏ qua</button><button className="button primary" form="password-form">Đổi mật khẩu</button></>}>
    <form id="password-form" className="form-grid" onSubmit={async (e) => { e.preventDefault(); setError(''); try { await api('/api/me/password', 'POST', Object.fromEntries(new FormData(e.currentTarget))); toast('Đã đổi mật khẩu. Các máy khác cần đăng nhập lại.'); onClose(); } catch (x) { setError(x.message); } }}>
      <Field label="Mật khẩu hiện tại"><input type="password" name="current" required autoFocus autoComplete="current-password" /></Field>
      <Field label="Mật khẩu mới" hint="Từ 8 ký tự"><input type="password" name="password" required minLength={8} autoComplete="new-password" /></Field>
      {error && <p className="form-error wide" role="alert">{error}</p>}</form></Modal>;
}

// The server refused something a manager may allow, or asks for an open shift: ask here, then the same request goes on.
export function Gatekeeper({ config }) {
  const [ask, setAsk] = useState(null);
  useEffect(() => { hooks.need = (need, message, again) => new Promise((resolve) => { setAsk({ need, message, again, resolve, n: Math.random() }); }); return () => { hooks.need = null; }; }, []);
  if (!ask) return null; const done = (v) => { setAsk(null); ask.resolve(v); };
  if (ask.need === 'shift') return <ShiftOpen config={config} note={ask.message} onClose={() => done(null)} onSaved={() => done({})} />;
  const demo = config.auth.mode === 'demo'; if (config.auth.mode === 'host') return <Modal title="Cần người có quyền" onClose={() => done(null)}><p>{ask.message}</p></Modal>;
  return <Modal key={ask.n} title="Cần quản lý duyệt" onClose={() => done(null)} footer={<><button className="button" onClick={() => done(null)}>Bỏ qua</button><button className="button primary" form="approve-form">Duyệt</button></>}>
    <form id="approve-form" className="form-grid" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); done({ approve: Object.fromEntries(new FormData(e.currentTarget)) }); }}>
      <p className={'wide' + (ask.again ? ' form-error' : '')}>{ask.message}</p>
      <Field label="Tên đăng nhập của quản lý"><input name="username" required autoFocus defaultValue={demo ? 'quanly' : ''} autoComplete="off" autoCapitalize="none" /></Field>
      <Field label="Mật khẩu" hint={demo ? 'Bản demo không kiểm tra mật khẩu' : ''}><input type="password" name="password" required={!demo} autoComplete="off" /></Field></form></Modal>;
}
