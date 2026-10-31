# Nguồn hồ sơ công khai đã tìm — 30/10/2026

Theo yêu cầu người dùng: dùng nguồn thực tế có sẵn, không tạo thêm dữ liệu mẫu.

## Đại học Tây Nguyên — công khai tài sản năm 2025

- Website chủ quản: https://www.ttn.edu.vn/
- Tài liệu tải được: https://www.ttn.edu.vn/attachments/article/7132/TB%20vv%20Cong%20khai%20TSC%202025.pdf
- Bản đính kèm khác đã đối chiếu: https://www.ttn.edu.vn/attachments/article/7154/Thong%20bao%20Cong%20khai%20Tai%20san%20cong%20nam%202025.pdf
- Hai file đều có 160 trang; thông tin tài sản thuộc Trường Đại học Tây Nguyên, mã đơn vị 1055537, kỳ công khai 2025. Đây không phải hồ sơ của tổ chức người dùng.
- File cục bộ: `.local/import-sources/ttn-cong-khai-tai-san-2025.pdf`.
- Trích thô 4.402 dòng danh mục trong bảng Mẫu 04b ở trang 6–158 vào `.local/import-sources/ttn-2025-danh-muc-trich-xuat.csv`; mỗi dòng giữ số trang, STT gốc, tên, nhóm, số lượng, diện tích, nguyên giá, giá trị còn lại, các cột hiện trạng và ghi chú dưới dạng chuỗi gốc. Đây là số dòng trích xuất, chưa xác nhận số tài sản riêng lẻ.
- Metadata nguồn và SHA-256 lưu trong `.local/import-sources/ttn-2025-source-manifest.json`.

## Những điểm cần đối chiếu trước khi nhập nghiệp vụ

- Bản thông báo tải về có chỗ số/ngày chưa điền; chỉ xác nhận đây là tài liệu đăng công khai trên website, không tự chứng nhận giá trị pháp lý hoặc tình trạng hiện tại của toàn bộ tài sản.
- Có đất, nhà, công trình và thiết bị, có dòng tổng hợp số lượng. Không tự chia thành nhiều hồ sơ cá thể hoặc suy ra mã/serial riêng nếu nguồn không có.
- Chưa quy đổi đơn vị tiền; bảng hình thành tài sản ghi nghìn đồng, cần đối chiếu đơn vị tại từng phụ lục trước ánh xạ `Price`.
- Hiện trạng sử dụng đúng mục đích không đồng nghĩa đã kiểm chứng tình trạng kỹ thuật `good`. Không tự tạo ngày mua, thời hạn bảo hành, tên phòng, bàn giao, sửa chữa, ảnh hay đợt kiểm kê.
- Người dùng đã duyệt nhập bộ Đại học Tây Nguyên. Dữ liệu được lưu dưới đơn vị nguồn `TTN_PUBLIC_2025`, không gán cho đơn vị dùng thử của các tài khoản.
- **Đã nạp 4.402 dòng vào bảng `PublishedAssets` ngày 30/10/2026.** Đây là hồ sơ công khai chỉ đọc, giữ giá trị gốc; không tự chuyển thành tài sản đang quản lý trong `Assets`. Muốn dùng vào bàn giao/kiểm kê cần đối chiếu hồ sơ cá thể, đơn vị tiền và các trường còn thiếu.

## Nguồn danh mục thiết bị bổ sung

Loughborough University cung cấp public API trên website chính thức: https://equipment.lboro.ac.uk/api/public ; danh mục JSON tại https://equipment.lboro.ac.uk/api/public/items.json . Có ID, tên, hãng/model và liên kết thiết bị. Không coi đây là sổ kế toán có nguyên giá, ngày mua hoặc kết quả kiểm kê. Không tải dữ liệu này vào DB nghiệp vụ.

## Tình trạng DB sau dọn dữ liệu mẫu

Đã xóa bộ minh họa theo yêu cầu, các bảng tài sản/phòng/bàn giao/sửa chữa/kiểm kê và phụ thuộc đều trống. Giữ nguyên 7 tài khoản và 7 grant; `KHOA_DEMO`/`BM_DEMO` còn vì đang được tài khoản dùng làm phạm vi quyền. Không tự đổi scope sang toàn trường. Backup trước dọn đã khôi phục thử vào DB riêng thành công. Đăng nhập cũ và trạng thái trống các trang đã được kiểm tra bằng trình duyệt.

Git local đã được khởi tạo trên nhánh `main` ngày 30/10/2026 theo yêu cầu người dùng. Tài liệu tải về, dữ liệu trích xuất và dump nằm trong `.local` đã ignore, không nằm trong commit.

## Cách mở trong ứng dụng

Đăng nhập bằng tài khoản có quyền xem tài sản trong phạm vi đơn vị nguồn (admin/manager toàn trường hiện có). Chọn menu **Hồ sơ công khai**, hoặc mở `http://127.0.0.1:4200/published-assets`. Có tìm tên/nhóm tiếng Việt, phân trang 20 dòng và chi tiết nguồn/trang PDF. Trường số lượng và giá trị là chuỗi gốc, ô trống hiển thị “Không ghi”; không suy ra trạng thái kỹ thuật từ hiện trạng sử dụng.

API: `GET /api/v1/published-assets?search=...&page=1&pageSize=20`, `GET /api/v1/published-assets/{id}`. Dùng quyền `assets.read` và scope đơn vị trước tìm kiếm/phân trang/đếm; chi tiết ngoài scope trả 404. Hồ sơ gốc chỉ đọc. Luồng tiếp nhận từng tài sản đã đối soát dùng `POST /api/v1/published-assets/{id}/intakes`, không tự nhập cả nhóm.

## Nhập và kiểm chứng

- Schema SQL Server hiện hành được quản lý trong `src/UniAssets.SqlServer.Migrations`; bảng hồ sơ giữ FK đơn vị, ràng buộc trang/kỳ/SHA-256 và unique `(SourceSha256, Ordinal)`.
- Công cụ chuẩn bị dữ liệu ban đầu đã gỡ sau chuyển đổi; mã có thể tra cứu trong Git. PDF, CSV và manifest SHA-256 được giữ trong `.local/import-sources`. Giá trị gốc và ID dẫn xuất từ hash/thứ tự nguồn đã được đối chiếu, không giả làm mã tài sản của trường.
- Đã backup trước migration và trước nhập; khôi phục bản sau migration vào DB tạm riêng. Nhập lần đầu 4.402 dòng; chạy lại thêm 0 dòng, thêm 0 audit. Bản sao diễn tập đã dọn.
- Nhập thật trong một transaction dùng khóa nghiệp vụ, so sánh toàn bộ trường gốc sau ghi, từ chối ghi đè nếu hồ sơ cùng nguồn đã khác. Đối chiếu hash nội dung tài khoản/grant trong transaction. Kết quả: 4.402 dòng/153 trang, 1 audit nguồn, 7 tài khoản/7 grant giữ nguyên, 0 tài sản quản lý/0 bàn giao giả.
- Sau nhập đã tạo backup `.local/backups/uniassets_20261030_045535_536.dump`.
- Kết quả giai đoạn nhập ban đầu: 12 domain, 35 integration/browser, 20 Angular và 3 Python tests (công cụ Python nay đã nghỉ dùng). UI thực tế kiểm tra admin thấy 4.402 dòng, tài khoản khoa ngoài phạm vi thấy 0, tìm tiếng Việt, chuyển trang, lỗi 503/thử lại, nguồn PDF và mobile 375 px. Sửa hồi quy form tìm phòng bị submit native gây tải lại trang; đã kiểm tra bằng trình duyệt.
