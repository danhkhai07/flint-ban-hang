# Flint Bán hàng — Module Preset

Module bán hàng dùng lại được cho nhiều khách: **bán tại quầy (POS), khách hàng, báo giá, đơn hàng, xuất kho, giao hàng và thu hộ, khách trả hàng, bảng giá, thu tiền và công nợ khách**. Có sẵn đăng nhập, phân quyền, nhật ký, sao lưu, nhập từ Excel và chốt ca, để chạy thật cho một cửa hàng ngay sau khi tạo dự án.

Demo: https://flint-ban-hang.pages.dev

## Nối với Flint Kho

Module chạy trên **cùng một cơ sở dữ liệu** với [Flint Kho](https://github.com/danhkhai07/flint-kho): `kho/engine.js` là engine của Kho, `sales.js` thêm các bảng bán hàng bên cạnh (đơn, thu tiền, trả hàng), `sales-extra.js` thêm vận đơn, bảng giá và ảnh hàng. Bấm "Xuất kho" trên đơn là lập một phiếu xuất (PX) thật của Kho trong cùng transaction, nên tồn, giá vốn và thẻ kho luôn khớp. Hủy PX bên Kho thì đơn tự trở về trạng thái chưa giao.

- **Khách mới:** chạy riêng module này, đã có sẵn các trang kho (`warehousePages: true`).
- **Khách đang dùng Flint Kho:** dừng Kho, sao lưu file SQLite, rồi trỏ `BANHANG_DB` vào chính file đó. Các bảng bán hàng được thêm vào, dữ liệu kho giữ nguyên. Nhớ chép các tùy chỉnh từ `kho.config.json` sang và để `demo.enabled: false`. Không chạy hai server cùng ghi một file.

Hai bản demo trên pages.dev không chung dữ liệu, vì mỗi tên miền có bộ nhớ trình duyệt riêng.

`kho/engine.js` khác bản gốc ở phần hàm trả về (thêm `tx`, `writeDocument`, `completeDocument`…) và sửa lỗi `randomUUID` khi ghi thanh toán NCC. `src/kho/` là các trang của Kho.

## Bê vào dự án mới

Cần Node 22.13 trở lên. Dữ liệu nằm trong một file SQLite, không cần cài thêm gì.

### Cách 1: phần mềm riêng cho một khách

```bash
npm run new -- ../tiem-hoa-sen --name "Tiệm Hoa Sen" --color "#0f766e"
cd ../tiem-hoa-sen
npm install && npm run build
npm start
```

Lệnh `new` chép mã nguồn, bỏ dữ liệu mẫu và điền sẵn cấu hình. Lần chạy đầu in ra một mã thiết lập: mở trang, nhập mã, đặt tên cửa hàng và tài khoản chủ. Trang đầu sẽ chỉ tiếp ba việc: điền thông tin cửa hàng, nhập danh sách hàng từ Excel, thêm nhân viên.

Đưa lên máy chủ: dùng `deploy/banhang.service` (systemd) hoặc `Dockerfile`, đặt sau Caddy, Nginx hoặc Cloudflare Tunnel để có HTTPS và ghi `BANHANG_TRUST_PROXY=1` trong `.env`. Các biến khác có ghi chú trong `.env.example`.

Khi preset có bản mới: `npm run new -- ../tiem-hoa-sen --update`. Lệnh này chép đè mã nguồn, giữ nguyên cấu hình, `public/`, `.env` và dữ liệu.

### Cách 2: gắn vào một web Node đã có

```js
import { createModule } from './ban-hang/module.mjs';

const banHang = createModule({
  db: 'data/banhang.sqlite',
  config: { ...cauHinh },                  // nội dung như banhang.config.json, hoặc đường dẫn tới file
  base: '/ban-hang',                       // trang nằm ở đường dẫn này
  user: (req) => req.session?.user && { id: req.session.user.id, name: req.session.user.name, role: 'cashier' },
  onEvent: (e) => { if (e.type === 'order.created') guiThongBao(e.data); },
});
app.use(banHang.handler);                  // Express, Connect; đặt sau phần đọc session
```

- `user` nối với đăng nhập sẵn có. Trả về `null` là chưa đăng nhập, `role` là id một vai trò trong `roles` (`owner`, `manager`, `cashier`, `stock` có sẵn). Bỏ `user` thì module tự có trang đăng nhập và tài khoản riêng. Khi dùng đăng nhập của web chính thì không có ô duyệt tại chỗ của quản lý.
- `onEvent` được gọi sau khi đã lưu, gồm `order.created`, `order.delivered`, `order.cancelled`, `receipt.created`, `return.created`, `shipment.moved`, `customer.created`, `item.updated`, `stock.changed`, `shift.closed`… Danh sách đủ nằm trong `ROUTES` của `platform.js`.
- Với `node:http`: `createServer((req, res) => banHang.handler(req, res, () => webCu(req, res)))`.
- Next.js và các framework tự quản lý server: chạy module thành một tiến trình riêng với `BANHANG_BASE=/ban-hang` rồi cho proxy chuyển đường dẫn đó sang. Tiến trình riêng dùng tài khoản riêng của module.
- Chạy `npm run build` trong thư mục module trước, vì trang web lấy từ `dist/`.
- Một file dữ liệu chỉ nên có một tiến trình ghi.

### Tài khoản và quyền

Bốn vai trò có sẵn: chủ cửa hàng, quản lý, thu ngân, thủ kho. Quyền, mức giảm giá tối đa và vai trò mới sửa ở trang Tài khoản. Máy chủ kiểm tra mọi yêu cầu, giao diện chỉ ẩn bớt nút. Giá vốn và lãi không được gửi về máy của người không có quyền xem.

Thu ngân bán thấp hơn mức cho phép, hủy chứng từ hoặc nhận trả hàng thì màn hình hỏi tài khoản quản lý để duyệt ngay tại quầy. Trang Nhật ký ghi ai làm gì, lúc nào, ai duyệt.

### Sao lưu

Máy chủ tự sao lưu mỗi ngày vào `backups/`, giữ 14 bản và kiểm tra từng bản đọc được. Chủ cửa hàng tải bản sao ở trang Cấu hình. Thư mục này nằm cùng máy, nên vẫn cần chép sang nơi khác.

```bash
npm run backup
npm run restore -- backups/banhang-….sqlite     # dừng máy chủ trước, file cũ được giữ lại
npm run password -- ten-dang-nhap               # đặt lại mật khẩu khi quên
```

## Chạy và sửa preset

```bash
npm install
npm test             # kiểm thử nghiệp vụ, quyền, đăng nhập, sao lưu, nhúng
npm run build
npm start            # http://127.0.0.1:5241, dữ liệu mẫu, không cần đăng nhập
npm run dev          # (song song với npm start) giao diện Vite có hot reload
```

Bản tĩnh cho Cloudflare Pages (SQLite WASM, mỗi người xem có dữ liệu riêng trong trình duyệt), chỉ để xem thử:

```bash
npm run build:static
npx wrangler pages deploy dist-static --project-name flint-ban-hang --branch main
```

| File | Việc |
| --- | --- |
| `kho/engine.js`, `sales.js`, `sales-extra.js` | Nghiệp vụ kho và bán hàng, không biết gì về web |
| `platform.js`, `import.js` | Quyền, duyệt, nhật ký, cấu hình, ca, chống lưu trùng, nhập Excel |
| `module.mjs`, `server.mjs` | Đăng nhập, sao lưu, phục vụ trang; chạy riêng hoặc gắn vào web khác |
| `src/` | Giao diện React; `src/localApi.js` chạy cùng phần nghiệp vụ trên trong trình duyệt cho bản demo |

## Cấu hình

### Hai kiểu giao diện

`"layout"` trong cấu hình chọn vị trí menu, đổi được ở trang Cấu hình, mục Vị trí menu. Nghiệp vụ và dữ liệu của hai kiểu là một.

| Giá trị | Giao diện |
| --- | --- |
| `side` (mặc định) | Menu bên trái, bộ lọc nằm trong nút cạnh ô tìm kiếm |
| `top` | Menu ngang phía trên, bộ lọc mở sẵn ở cột trái, bảng có cột Mã và Thời gian |

Dự án mới dùng menu ngang ngay từ đầu: `npm run new -- ../ten-du-an --name "Tên cửa hàng" --menu top`. Bản demo tĩnh có menu ngang: `npm run build:static:top` (màu và kiểu menu nằm trong `.env.static-top`). Toàn bộ kiểu dáng riêng nằm trong `src/top.css`, `src/TopMenu.jsx` và `src/pages/HomeTop.jsx`.

`banhang.config.json` là giá trị ban đầu. Những mục sửa trên trang Cấu hình được lưu trong dữ liệu và thắng file.

| Khóa | Ý nghĩa |
| --- | --- |
| `brand`, `company` | Tên, màu, logo; thông tin công ty in trên báo giá, đơn, phiếu thu |
| `labels` | Cách gọi hàng, kho, khách, đơn, hóa đơn, phiếu trả, vận đơn, bảng giá, phí giao hàng |
| `carriers` | Đơn vị giao hàng được chọn trên vận đơn |
| `returnReasons`, `failedDeliveryReason` | Lý do khách trả hàng; lý do tự ghi khi vận đơn hoàn về |
| `priceRounding` | Làm tròn giá tính theo % của bảng giá, ví dụ 100 đồng |
| `customerGroups` | Nhóm khách và % chiết khấu tự điền khi lên đơn |
| `walkInCustomer` | Mã khách lẻ dùng mặc định ở quầy (khách này không được ghi nợ tại quầy). Để trống thì tự tạo KHACHLE |
| `categoryIcons` | Biểu tượng của từng nhóm hàng trên trang bán tại quầy: bolt, drop, paint, wrench, box |
| `salespeople`, `channels` | Nhân viên bán, kênh bán |
| `taxRates`, `defaultTaxRate` | Thuế suất VAT được chọn |
| `quoteValidDays`, `quoteTerms` | Hạn hiệu lực và điều khoản in trên báo giá |
| `creditLimit` | `warn` cảnh báo, `block` chặn xuất kho khi vượt hạn mức nợ, `off` bỏ qua |
| `showProfit` | Hiện hoặc ẩn lãi gộp với người được xem giá vốn |
| `transfer`, `transferMethod` | Mã ngân hàng (BIN), số và tên tài khoản để hiện mã QR ở quầy; hình thức thanh toán nào thì hiện mã |
| `shifts` | `optional` thu ngân tự chọn mở ca, `required` phải mở ca mới thu được tiền, `off` tắt |
| `roles` | Vai trò và quyền ban đầu, để trống thì dùng bốn vai trò có sẵn |
| `warehousePages` | `true` đủ trang kho, `false` chỉ còn tồn, hàng hóa và phiếu xuất |
| `numbering`, `paymentMethods`, `units`, `itemFields`, `issueReasons`, `quantityDecimals`, `allowNegativeStock` | Như Flint Kho |

## Quy tắc nghiệp vụ

- **Bán tại quầy (`/pos`):** màn hình chỉ có hai phần. Bên trái là ô tìm hàng (gõ tên hoặc quét mã vạch), danh sách hàng đã chọn và các thẻ hàng bán chạy có ảnh. Bên phải là khách, tổng tiền và cách trả tiền. Bấm vào giá trên dòng hàng để sửa đơn giá, giảm % hoặc ghi chú. Giảm giá, giao hàng, đặt trước, ghi chú, VAT chỉ mở ra khi cần. Một lần thanh toán tạo đơn, phiếu xuất và phiếu thu cùng lúc; khách có tên thì chọn được "Ghi nợ". Mở được 8 phiếu song song. F3 tìm hàng, F4 khách, F6 phiếu mới, F8 tiền khách đưa, F9 thanh toán. Nút menu ở góc phải có kho, nhân viên, chứng từ gần đây, trả hàng, in tạm tính, in phiếu nhặt hàng, tùy chọn và lối về trang quản lý.
- **Trả bằng nhiều hình thức:** một đơn có thể vừa tiền mặt vừa chuyển khoản, mỗi phần là một phiếu thu. Chọn chuyển khoản thì hiện mã VietQR có sẵn số tiền và nội dung, nội dung đó cũng được ghi vào phiếu thu để đối chiếu.
- **Ca thu ngân:** mỗi người một két. Mở ca với tiền có sẵn, ghi tiền lấy ra bỏ vào, cuối ca đếm tiền và xem chênh lệch.
- **Bảng giá:** tăng giảm theo % so với giá bán, có thể đặt giá riêng từng mặt hàng, có thời hạn. Tự áp dụng theo khách riêng trước, rồi đến nhóm khách. Giá trong bảng là giá cuối, không cộng thêm chiết khấu nhóm. Giá gõ tay được giữ nguyên.
- **Khách trả hàng:** trả một phần hoặc toàn bộ phần đã giao, hàng nhập lại kho, giá trị trả tính theo giá thực bán. Phần trả trừ vào nợ của đơn trước, còn dư thì hoàn tiền hoặc để thành tiền trả trước.
- **Giao hàng:** Chờ xử lý → Đã bàn giao → Đang giao → Đã giao, hoặc Giao thất bại → Đã hoàn về (tự lập phiếu trả hàng). Tiền thu hộ (COD) là khoản đơn vị giao còn giữ, không bị trừ bằng tiền trả trước của khách và không tính là nợ quá hạn.
- **Báo giá:** Nháp → Đã gửi → Đã thành đơn / Khách từ chối; quá ngày hiệu lực thì tự hiện Hết hạn.
- **Đơn hàng:** Nháp → Đã xác nhận (giữ hàng, trừ vào số "bán được") → Xuất một phần → Đã giao đủ. Giao được nhiều đợt, từ kho khác nhau.
- **Công nợ phát sinh khi giao hàng**, theo tỷ lệ giá trị phần đã giao (gồm giảm giá, VAT, phí). Hạn trả = ngày giao đợt đầu + số ngày được nợ.
- **Tiền thu theo đơn** ở lại đơn đó. Tiền thu chung, tiền của đơn đã hủy và phần thu dư sẽ trừ nợ đầu kỳ trước, rồi đến đơn giao cũ nhất; còn dư là tiền khách trả trước, có thể hoàn lại.
- **Hạn mức nợ** (khi đặt `block`) tính sau khi trừ tiền khách trả ngay lúc mua, nên khách trả đủ vẫn mua được.
- **Giao thất bại, hàng hoàn về đủ** thì khách không còn nợ phí giao hàng. Khách nhận rồi mới trả hàng thì phí giao vẫn tính.
- **Hủy đơn** hoàn hàng về kho và chuyển tiền đã thu thành tiền trả trước.
- Tiến độ giao, số đã thu và công nợ đều được tính lại từ chứng từ, không lưu sẵn, nên không bị lệch khi hủy phiếu.

Ảnh hàng tải lên ở trang Hàng hóa. 14 ảnh của dữ liệu mẫu nằm trong `public/hinh/`, là ảnh 3D tạo bằng AI (không phải ảnh chụp hàng thật, không có nhãn hiệu).

Chưa có: sổ quỹ chung, hóa đơn điện tử, tự đối chiếu tiền chuyển khoản với ngân hàng (thu ngân tự xem tiền đã vào), bán khi mất mạng.

## Giấy phép

Bảo lưu mọi quyền. Chỉ được sử dụng khi có sự cho phép bằng văn bản của Flint Software, xem [LICENSE](LICENSE).
