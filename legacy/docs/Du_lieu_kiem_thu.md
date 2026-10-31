# Dữ liệu kiểm thử trong PostgreSQL phát triển

**Đã dọn theo yêu cầu người dùng ngày 30/10/2026.** Các số liệu bên dưới là lịch sử bộ dữ liệu đã xóa, không phải dữ liệu hiện có. Đã xóa 30 tài sản, 5 phòng, 33 bàn giao, 7 sửa chữa, 3 kiểm kê, 21 dòng kiểm kê, 1 thiết bị thừa, 2 ảnh, 3 đơn vị kiểm thử và lịch sử liên quan. Giữ nguyên 7 tài khoản, 7 grant và các đơn vị gắn phạm vi quyền. Backup trước khi dọn đã khôi phục kiểm tra thành công; có biên nhận thao tác trong audit. Không tự nạp lại bộ mẫu.

Được người dùng yêu cầu tạo ngày 30/10/2026. Đây là dữ liệu minh họa có lưu thật trong `uniassets_dev`, không phải hồ sơ tài sản thật của trường. Tên có nhãn `[KIỂM THỬ]`, mã tài sản `TEST-TS-*`, mã phòng `TEST-*` để phân biệt với dữ liệu nhập sau này.

## Bộ dữ liệu ban đầu

| Loại | Số lượng / trạng thái |
|---|---|
| Đơn vị mới | 3, bổ sung vào cây đơn vị và phạm vi của các tài khoản hiện có |
| Phòng | 5: TEST-P101, TEST-P102, TEST-KHO, TEST-P201, TEST-KT101 |
| Tài sản | 30: 22 tốt, 3 hỏng, 3 đang sửa, 2 ngừng sử dụng |
| Bàn giao | 33: 29 đã nhận, 3 chờ nhận, 1 đã hủy; có bàn giao liên đơn vị |
| Sửa chữa | 7: 2 mới, 1 đã phân công, 1 đang xử lý, 1 chờ xác nhận, 1 hoàn tất, 1 từ chối |
| Kiểm kê | 3: P101 đang ghi nhận/còn chênh lệch; P102 đã chốt; P201 mới tạo |
| Minh chứng | 2 ảnh minh họa, không phải ảnh chụp thiết bị thật |

Tài khoản kỹ thuật viên có 4 phiếu được giao. Giảng viên có 2 yêu cầu do chính tài khoản đó tạo; chỉ thấy tài sản thuộc BM_DEMO. Tài khoản kiểm kê có thể mở đợt P101 để xử lý chênh lệch và thiết bị thừa. Giữ nguyên 7 tài khoản và mật khẩu hiện có.

## Cách sử dụng

Mở `http://127.0.0.1:4200/` và đăng nhập như trước. Nếu đang ở Tổng quan, bấm mục khác rồi quay lại để tải số liệu mới. Dữ liệu vẫn còn sau khi tải lại trang hoặc khởi động lại ứng dụng. Thao tác của bạn sẽ thay đổi dữ liệu này thật trong DB phát triển.

## Công cụ nạp

```powershell
. ./tools/use-dev-tools.ps1
node tools/seed-development-data.cjs --allow-development-seed
```

- Chỉ chạy trên PostgreSQL local `uniassets_dev` cổng 55432 và API loopback cổng 5180, sau khi đã backup bằng `tools/backup-postgres.ps1`.
- Dùng tài khoản thử tại `.local/demo-accounts.json`; không ghi mật khẩu vào source, dòng lệnh hoặc log. Không tự tạo hay reset tài khoản nếu đăng nhập thất bại.
- Tạo mọi tài sản/phiếu qua API để có kiểm tra quyền, trạng thái, transaction và audit. Không chèn SQL bỏ qua nghiệp vụ.
- Nhật ký bước nạp nằm ở `.local/test-data-manifest.json`, đã ignore. Khi đã hoàn tất, chạy lại chỉ đọc đối chiếu; không tạo trùng hoặc đặt lại trạng thái đã được người dùng xử lý.
- Nếu dừng giữa chừng, giữ manifest và backup; chạy lại tiếp tục các bước chưa xong. Không xóa manifest để cố đặt lại dữ liệu. Công cụ không có chức năng xóa hoặc reset dữ liệu.

## Đã đối chiếu

Truy vấn trực tiếp DB xác nhận giữ 7 tài khoản, 30 tài sản, 5 phòng, 33 bàn giao, 7 sửa chữa, 3 kiểm kê và 2 ảnh. Không có nhiều phiếu pending cùng tài sản; các dòng kiểm kê đã chốt khớp phiên bản/vị trí/tình trạng hồ sơ. Kiểm tra API xác nhận scope giảng viên, assignment kỹ thuật viên và tổng báo cáo; file Excel được mở và đọc lại bằng ExcelJS. Chạy công cụ lần hai không tăng số bản ghi hoặc reset trạng thái.

Tại thời điểm tạo bộ dữ liệu kiểm thử, thư mục chưa có Git. Ngày 30/10/2026 đã khởi tạo Git theo yêu cầu người dùng; dữ liệu/credentials trong `.local` luôn được ignore.
