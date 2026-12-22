import React, { useState } from 'react';
import { api } from '../lib.js';
import { PageHead } from '../ui.jsx';

const Fact = ({ label, children, wide }) => <div className={wide ? 'wide' : ''}><dt>{label}</dt><dd>{children}</dd></div>;

export default function Settings({ config, toast }) {
  const [busy, setBusy] = useState(false);
  async function reset() {
    if (!window.confirm('Xóa toàn bộ dữ liệu hiện tại và nạp lại dữ liệu mẫu?')) return;
    setBusy(true);
    try { await api('/api/demo/reset', 'POST', {}); toast('Đã nạp lại dữ liệu mẫu.'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return <>
    <PageHead title="Cấu hình module" sub="Mọi tham số dưới đây nằm trong một file banhang.config.json, đổi là nhân bản cho khách khác." />
    <div className="grid-2">
      <section className="card"><h2>Bán hàng</h2><dl className="facts">
        <Fact label="Nhóm khách và chiết khấu" wide>{config.customerGroups.map((g) => `${g.label} ${g.discount}%`).join(' · ')}</Fact>
        <Fact label="Nhân viên bán" wide>{config.salespeople.join(', ')}</Fact>
        <Fact label="Kênh bán" wide>{config.channels.join(', ')}</Fact>
        <Fact label="Thuế suất VAT">{config.taxRates.map((r) => r + '%').join(', ')}</Fact>
        <Fact label="Báo giá có hiệu lực">{config.quoteValidDays} ngày</Fact>
        <Fact label="Khi vượt hạn mức nợ">{{ warn: 'Cảnh báo', block: 'Chặn xuất kho', off: 'Bỏ qua' }[config.creditLimit]}</Fact>
        <Fact label="Hiện lãi gộp">{config.showProfit ? 'Có' : 'Không'}</Fact>
        <Fact label="Lý do trả hàng" wide>{(config.returnReasons ?? []).join(', ')}</Fact>
        <Fact label="Đơn vị giao" wide>{(config.carriers ?? []).join(', ')}</Fact>
        <Fact label="Hình thức thanh toán" wide>{config.paymentMethods.join(', ')}</Fact>
      </dl></section>
      <section className="card"><h2>Nhận diện và kho</h2><dl className="facts">
        <Fact label="Tên ứng dụng">{config.brand.name}</Fact>
        <Fact label="Màu nhấn"><span className="swatch" style={{ background: config.brand.accent }} /> {config.brand.accent}</Fact>
        <Fact label="Thông tin in trên phiếu" wide>{config.company.name} · {config.company.address}</Fact>
        <Fact label="Đủ trang nghiệp vụ kho">{config.warehousePages ? 'Có' : 'Chỉ tồn và phiếu xuất'}</Fact>
        <Fact label="Cho phép âm kho">{config.allowNegativeStock ? 'Có' : 'Không'}</Fact>
        <Fact label="Tiền tố số chứng từ" wide>{Object.values(config.numbering).join(' · ')}</Fact>
      </dl></section>
    </div>
    {config.demo.enabled && <section className="card"><h2>Dữ liệu mẫu</h2>
      <p className="muted">{config.demo.local && 'Dữ liệu demo được lưu riêng trên trình duyệt của bạn. '}Nạp lại để trả khách, báo giá, đơn, phiếu thu và tồn kho về trạng thái ban đầu.</p>
      <p><button className="button danger" disabled={busy} onClick={reset}>{busy ? 'Đang nạp…' : 'Nạp lại dữ liệu mẫu'}</button></p></section>}
  </>;
}
