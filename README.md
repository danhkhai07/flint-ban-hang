# Flint Bán hàng — Module Preset

Module bán hàng dùng lại được cho nhiều khách: **bán tại quầy (POS), khách hàng, báo giá, đơn hàng, xuất kho, thu tiền và công nợ khách**. Mọi khác biệt giữa các khách nằm trong `banhang.config.json` và `seed/demo.json`.

Demo: https://flint-ban-hang.pages.dev

## Nối với Flint Kho

Module chạy trên **cùng một cơ sở dữ liệu** với [Flint Kho](https://github.com/danhkhai07/flint-kho): `kho/engine.js` là engine của Kho, `sales.js` thêm các bảng bán hàng bên cạnh. Bấm "Xuất kho" trên đơn là lập một phiếu xuất (PX) thật của Kho trong cùng transaction, nên tồn, giá vốn và thẻ kho luôn khớp. Hủy PX bên Kho thì đơn tự trở về trạng thái chưa giao.

- **Khách mới:** chạy riêng module này, đã có sẵn các trang kho (`warehousePages: true`).
- **Khách đang dùng Flint Kho:** dừng Kho, sao lưu file SQLite, rồi trỏ `BANHANG_DB` vào chính file đó. Các bảng bán hàng được thêm vào, dữ liệu kho giữ nguyên. Nhớ chép các tùy chỉnh từ `kho.config.json` sang và để `demo.enabled: false`. Không chạy hai server cùng ghi một file.

Hai bản demo trên pages.dev không chung dữ liệu, vì mỗi tên miền có bộ nhớ trình duyệt riêng.

`kho/engine.js` khác bản gốc ở phần hàm trả về (thêm `tx`, `writeDocument`, `completeDocument`…) và sửa lỗi `randomUUID` khi ghi thanh toán NCC. `src/kho/` là các trang của Kho.

## Chạy

```bash
npm install
npm test             # kiểm thử nghiệp vụ
npm run build
npm start            # http://127.0.0.1:5241, tạo banhang.sqlite
npm run dev          # (song song với npm start) giao diện Vite có hot reload
```

Bản tĩnh cho Cloudflare Pages (SQLite WASM, mỗi người xem có dữ liệu riêng trong trình duyệt):

```bash
npm run build:static
npx wrangler pages deploy dist-static --project-name flint-ban-hang --branch main
```

Yêu cầu Node ≥ 22.23. Biến môi trường: `PORT`, `HOST`, `BANHANG_DB`, `BANHANG_CONFIG`, `BANHANG_PASSWORD_VERIFIER` (tạo bằng `npm run password -- "mat-khau"`), `BANHANG_DEMO=0`, `BANHANG_FRAME_ANCESTORS`.

## Nhân bản cho khách mới

Sửa `banhang.config.json`:

| Khóa | Ý nghĩa |
| --- | --- |
| `brand`, `company` | Tên, màu, logo; thông tin công ty in trên báo giá, đơn, phiếu thu |
| `labels` | Cách gọi hàng, kho, khách, đơn, phí giao hàng |
| `customerGroups` | Nhóm khách và % chiết khấu tự điền khi lên đơn |
| `walkInCustomer` | Mã khách lẻ dùng mặc định ở quầy (khách này không được ghi nợ tại quầy) |
| `categoryIcons` | Biểu tượng của từng nhóm hàng trên trang bán tại quầy: bolt, drop, paint, wrench, box |
| `salespeople`, `channels` | Nhân viên bán, kênh bán |
| `taxRates`, `defaultTaxRate` | Thuế suất VAT được chọn |
| `quoteValidDays`, `quoteTerms` | Hạn hiệu lực và điều khoản in trên báo giá |
| `creditLimit` | `warn` cảnh báo, `block` chặn xuất kho khi vượt hạn mức nợ, `off` bỏ qua |
| `showProfit` | Hiện hoặc ẩn lãi gộp trên giao diện |
| `warehousePages` | `true` đủ trang kho, `false` chỉ còn tồn, hàng hóa và phiếu xuất |
| `numbering`, `paymentMethods`, `units`, `itemFields`, `issueReasons`, `quantityDecimals`, `allowNegativeStock` | Như Flint Kho |

Rồi thay `seed/demo.json`, hoặc tắt `demo.enabled` khi bàn giao thật.

## Quy tắc nghiệp vụ

- **Bán tại quầy (`/pos`):** một lần thanh toán tạo đơn, phiếu xuất và phiếu thu cùng lúc. Quét mã vạch hoặc gõ mã rồi Enter; F3 tìm hàng, F9 thanh toán; giữ được nhiều hóa đơn đang mở; in hóa đơn khổ 80mm.
- **Báo giá:** Nháp → Đã gửi → Đã thành đơn / Khách từ chối; quá ngày hiệu lực thì tự hiện Hết hạn.
- **Đơn hàng:** Nháp → Đã xác nhận (giữ hàng, trừ vào số "bán được") → Xuất một phần → Đã giao đủ. Giao được nhiều đợt, từ kho khác nhau.
- **Công nợ phát sinh khi giao hàng**, theo tỷ lệ giá trị phần đã giao (gồm giảm giá, VAT, phí). Hạn trả = ngày giao đợt đầu + số ngày được nợ.
- **Tiền thu theo đơn** ở lại đơn đó. Tiền thu chung, tiền của đơn đã hủy và phần thu dư sẽ trừ nợ đầu kỳ trước, rồi đến đơn giao cũ nhất; còn dư là tiền khách trả trước, có thể hoàn lại.
- **Hủy đơn** hoàn hàng về kho và chuyển tiền đã thu thành tiền trả trước.
- Tiến độ giao, số đã thu và công nợ đều được tính lại từ chứng từ, không lưu sẵn, nên không bị lệch khi hủy phiếu.

Chưa có: khách trả lại một phần hàng, hóa đơn điện tử, phân quyền theo nhân viên.

## Giấy phép

Bảo lưu mọi quyền. Chỉ được sử dụng khi có sự cho phép bằng văn bản của Flint Software, xem [LICENSE](LICENSE).
