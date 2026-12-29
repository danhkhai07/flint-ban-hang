# Flint Bán hàng

Module bán hàng dùng cho nhiều khách: **bán tại quầy, khách hàng, báo giá, đơn hàng, giao hàng và thu hộ, trả hàng, bảng giá, thu tiền, công nợ và chốt ca**, kèm đủ trang kho, tài khoản, phân quyền và nhật ký.

Bản menu ngang: https://flint-ban-hang-topbar.pages.dev

Backend **Go**, giao diện **TypeScript** (React), chia theo nghiệp vụ (**Domain-Driven Design**), cài được như ứng dụng (**PWA**).

Demo: https://flint-ban-hang.pages.dev

## Chạy

Cần Go 1.26 và Node 22 để build. Máy chủ của khách chỉ cần một file `bin/flint`, giao diện nằm sẵn bên trong.

```bash
make            # build giao diện và máy chủ, ra bin/flint
./bin/flint     # http://127.0.0.1:5240, cấu hình configs/ban-hang
make test       # test Go, kiểm tra kiểu TypeScript
make demo       # bản demo tĩnh cho Cloudflare Pages, ra web/dist-demo
deploy/release.sh   # gói cài đặt cho máy chủ của khách, ra release/
```

Cài lên máy chủ của khách, đăng nhập lần đầu, HTTPS, sao lưu, nâng cấp: xem [docs/HUONG-DAN-CAI-DAT.md](docs/HUONG-DAN-CAI-DAT.md).

| Biến môi trường | Ý nghĩa |
| --- | --- |
| `HOST`, `PORT` | Địa chỉ và cổng (mặc định 127.0.0.1, 5240) |
| `FLINT_CONFIG` | File cấu hình của khách (mặc định `configs/ban-hang/config.json`) |
| `FLINT_DB` | File SQLite (mặc định `flint.sqlite`). File của bản JavaScript trước đây mở được luôn, nhớ sao lưu trước |
| `FLINT_TRUST_PROXY=1` | Khi chạy sau Caddy, Nginx hoặc Cloudflare Tunnel |
| `FLINT_BASE` | Đặt trang ở một đường dẫn con, ví dụ `/ban-hang` |
| `FLINT_COOKIE` | Tên cookie đăng nhập. Đặt khác nhau khi nhiều bản chạy chung một địa chỉ |
| `FLINT_BACKUPS`, `FLINT_BACKUP_KEEP` | Thư mục sao lưu và số bản giữ lại (mặc định 14). `off` để tắt |
| `FLINT_BACKUP_HOOK` | Chương trình nhận đường dẫn của mỗi bản sao lưu mới, để chép sang máy khác |
| `FLINT_BACKUP_DAILY=0` | Không tự sao lưu mỗi ngày, khi đã có lịch bên ngoài |
| `FLINT_DEMO=0` | Tắt dữ liệu mẫu |
| `FLINT_FRAME_ANCESTORS` | Các trang được nhúng ứng dụng trong iframe |

Lần đầu mở trang, nhập mã thiết lập mà máy chủ in ra để tạo tài khoản chủ. `flint help` liệt kê các lệnh sao lưu, khôi phục, đặt lại mật khẩu.

`GET /healthz` cho biết máy chủ và dữ liệu có sẵn sàng không.

## Khách mới

```bash
./bin/flint new configs/<khách> --name "Tên cửa hàng" --color "#0f766e"
FLINT_CONFIG=configs/<khách>/config.json ./bin/flint
```

Lệnh này tạo thư mục khách mới từ `configs/ban-hang` và bỏ dữ liệu của bản mẫu. Sửa tiếp trong `config.json` (cách gọi, đơn vị, tiền tố số phiếu), đặt logo và biểu tượng ứng dụng (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) trong `configs/<khách>/public/`. Cấu hình sai thì chương trình báo lỗi ngay lúc mở.

## Cấu hình

### Hai kiểu giao diện

`"layout"` trong cấu hình chọn một trong sáu bố cục, đổi được ở xấp ảnh góc phải đầu mỗi trang (người có quyền Cấu hình mới thấy) hoặc ở trang Cấu hình, mục Bố cục: `side` menu trái, `top` menu ngang, `tiles` ô lớn, `split` danh sách và chi tiết, `grid` bảng dày nhiều tab, `dock` thanh nổi. Nghiệp vụ và dữ liệu của cả sáu là một.

| Giá trị | Giao diện |
| --- | --- |
| `side` (mặc định) | Menu bên trái, bộ lọc nằm trong nút cạnh ô tìm kiếm |
| `top` | Menu ngang phía trên, bộ lọc mở sẵn ở cột trái, bảng có cột Mã và Thời gian |

Khách mới dùng menu ngang ngay từ đầu: thêm `--menu top` vào lệnh `flint new`. Bản demo có menu ngang: `make demo DEMOFLAGS="-layout top"`.

`config.json` là giá trị ban đầu. Những mục sửa trên trang Cấu hình được lưu trong dữ liệu và thắng file.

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

## Cấu trúc

```
internal/kernel/            thứ mọi nghiệp vụ dùng chung: lỗi, số, chữ, mã
internal/platform/          hạ tầng: dữ liệu, đánh số, sự kiện, đường dẫn API, máy chủ web, cấu hình
internal/access/            Tài khoản, phân quyền, nhật ký
internal/delivery/          Vận đơn
internal/importing/         Nhập danh sách từ Excel
internal/inventory/         Kho: chứng từ, thẻ kho, giá vốn
internal/pricing/           Bảng giá
internal/purchasing/        Nhà cung cấp và công nợ
internal/sales/             Khách, báo giá, đơn, thu tiền
internal/shifts/            Ca thu ngân
internal/suite/             ghép các nghiệp vụ thành một ứng dụng; máy chủ, demo và test đều bắt đầu từ đây
cmd/flint, cmd/demo         máy chủ; và cùng chương trình đó chạy trong trình duyệt
web/src/domains/<tên>/      trang và api.ts của từng nghiệp vụ, trùng tên với bên Go
web/src/products/           menu, giao diện và các trang của sản phẩm
configs/<khách>/            cấu hình, dữ liệu mẫu, logo
```

Mỗi nghiệp vụ gồm `domain/` (quy tắc thuần Go, không biết tới database hay web), `app/` (việc người dùng làm được), `sqlite/` (lưu và đọc) và `module.go` (đường dẫn API, kiểu cho TypeScript).

Quy ước:

1. **Quy tắc nằm trong `domain`.** Tồn kho chỉ đổi qua `StockCard`, nên tồn và thẻ kho không thể lệch nhau.
2. **Nghiệp vụ chỉ ghi bảng của mình.** Cần nghiệp vụ khác phản ứng thì phát sự kiện: phiếu nhập hoàn thành, `purchasing` tự ghi khoản trả nhà cung cấp. Cần hỏi thì qua một interface trong `ports.go`. Báo cáo được đọc chéo bảng, không được ghi.
3. **Một yêu cầu là một transaction**, kể cả khi đi qua nhiều nghiệp vụ: hoặc xong hết, hoặc không có gì thay đổi.
4. **Kiểu dữ liệu viết một lần ở Go.** `make types` sinh `types.gen.ts`; đổi tên trường ở Go mà quên giao diện thì không build được.
5. **Đổi cấu trúc bảng** là thêm một bước vào cuối `Migrations`, không sửa bước cũ.
6. **Lỗi cho người dùng** dùng `kernel.Invalid(...)`; lỗi khác được ghi log và người dùng chỉ thấy câu chung.

## Demo không cần máy chủ

Demo nằm trên hosting tĩnh, nơi máy chủ Go không chạy được. `cmd/demo` biên dịch chính chương trình Go này sang WebAssembly, chạy trong trình duyệt trên SQLite; mỗi người xem có dữ liệu riêng trên máy họ. Nhờ vậy demo luôn đúng như bản bàn giao, không phải viết nghiệp vụ hai lần, và không mở thêm cổng nào ra internet. Tải lần đầu khoảng 2 MB sau khi nén.

## Chừa chỗ cho dự án lớn hơn

- Dữ liệu đứng sau interface `Store` và `Reports`: thêm bản PostgreSQL cạnh `sqlite/` là chạy được nhiều máy chủ, quy tắc nghiệp vụ không đổi. Đăng nhập, đánh số và phần báo cáo cũng cần bản PostgreSQL. Hiện chưa làm.
- Trợ lý AI có thể gọi đúng các hàm trong `app/` như người dùng, nên chịu cùng quy tắc. Hiện chưa làm.

## Giấy phép

Bảo lưu mọi quyền, xem [LICENSE](LICENSE).
