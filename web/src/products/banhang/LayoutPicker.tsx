// The layout of the shop in the settings. It applies at once, everywhere, without loading the page again.
import { useState } from 'react';
import { saveSettings } from '../../domains/access/api';
import { Icon } from '../../kit/icons';
import { LAYOUTS, layoutNow, type Layout } from '../../kit/layout';
import { message } from '../../shared/api';
import { setDemoLayout } from '../../shared/session';
import { Look } from '../common/Looks';
import type { RouteProps } from '../common/sections';

export default function LayoutPicker({ config, toast, reloadConfig }: RouteProps) {
  const [busy, setBusy] = useState(false); const now = layoutNow();
  async function pick(id: Layout, name: string) {
    if (id === now || busy) return; setBusy(true);
    try { await saveSettings({ layout: id }); if (config.auth.mode === 'demo') setDemoLayout(id); await reloadConfig(); toast(`Đã đổi sang bố cục ${name}.`); } catch (e) { toast(message(e), 'error'); } finally { setBusy(false); }
  }
  return <section className="setting layouts"><h2>Bố cục</h2><p className="muted">Chọn kiểu màn hình hợp với cửa hàng. Đổi lúc nào cũng được, dữ liệu giữ nguyên. Điện thoại luôn dùng thanh nổi phía dưới.</p>
    <div className="layout-cards">{LAYOUTS.map((l) => <button key={l.id} type="button" aria-pressed={l.id === now} onClick={() => void pick(l.id, l.name)}><Look id={l.id} /><b>{l.name}{l.id === now && <span><Icon name="check" size={14} />Đang dùng</span>}</b><small>{l.note}</small></button>)}</div></section>;
}
