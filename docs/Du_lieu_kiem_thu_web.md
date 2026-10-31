# Bộ dữ liệu để kiểm thử web

> Bộ dữ liệu mô tả dưới đây là kịch bản hồi quy cũ. DB local hiện dùng [bộ dữ liệu vận hành mô phỏng](Du_lieu_van_hanh_mo_phong.md); không chạy lại bộ nạp 66 tài sản trên DB đã chuyển đổi.

Bộ `uniassets-web-test-v2` được tạo theo yêu cầu trên DB local `UniAssets`, không phải hồ sơ tài sản thực tế. Mã tài sản/phòng bắt đầu `WEB-`, ghi chú/phiếu có nhãn `[KIỂM THỬ WEB]`. Giữ nguyên tài khoản, mật khẩu, grant và 4.402 hồ sơ nguồn gốc.

Dữ liệu nghiệp vụ được tạo qua API thật, gồm 66 tài sản (60 tạo mới, 6 tiếp nhận từ nguồn mô phỏng), 12 phòng, 69 phiếu bàn giao (64 đã nhận, 3 chờ, 2 hủy), 14 phiếu sửa chữa đủ sáu trạng thái, 5 đợt kiểm kê (2 đã chốt, 3 mở), 4 ảnh, 2 thiết bị thừa (1 chưa xử lý) và một dòng kiểm kê đã lưu trữ vẫn giữ ảnh/ghi chú. Đơn vị cơ sở KHOA_DEMO/BM_DEMO giữ ID để tài khoản cũ còn đúng scope, tên hiển thị được đổi sang khoa/bộ môn của kịch bản. Thêm 5 đơn vị để kiểm tra cây tổ chức và dữ liệu ngoài quyền.

## Nạp chủ động

Không tự nạp khi `npm start`. Chỉ dùng trên môi trường local do người dùng yêu cầu:

1. `./tools/backup-sqlserver.ps1 -VerifyRestore`.
2. `sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/web-test-sources.sql`. Lệnh này chỉ bổ sung 6 dòng nguồn mô phỏng được đánh dấu rõ, không sửa hồ sơ nguồn gốc.
3. Chạy ứng dụng bằng `npm start`, rồi ở terminal khác: `. ./tools/use-dev-tools.ps1; node tools/seed-web-test-data.cjs`.
4. `sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/verify-web-test-data.sql`.

Thông tin đăng nhập đọc từ `.local/demo-accounts.json` hoặc đường dẫn `UNIASSETS_SEED_ACCOUNTS`, cần có các role admin/lecturer/technician trong file. Không in hoặc commit mật khẩu. Script dùng OIDC Code + PKCE; thao tác ghi dùng API và đăng xuất các phiên của script sau khi xong. Các tài khoản hiện có không bị đặt lại mật khẩu.

Checkpoint ở `.local/web-test-v2.json`, hoặc `UNIASSETS_SEED_MANIFEST` cho DB kiểm thử riêng. Khi chạy lại, bỏ qua bước đã ghi nhận và xác minh kết quả; không lặp lại các POST đã hoàn thành. Nếu mất kết nối sau POST nhưng trước khi lưu checkpoint, đối chiếu DB trước khi tiếp tục, không tự xóa dữ liệu hoặc phát lại mù. Nếu đã có mã WEB nhưng thiếu checkpoint thì script từ chối tạo trùng. Không dùng checkpoint của một DB khác.

Các bảng kỹ thuật không dùng tới, như đăng nhập nhà cung cấp ngoài, claims riêng hoặc `sysdiagrams`, có thể vẫn trống. Không thêm token/claim giả chỉ để mọi bảng có dòng. Phiên/token thật phát sinh khi đăng nhập, các bảng quyền và migration giữ cơ chế hiện có.

## Kiểm tra trên giao diện

- Admin/manager: xem đủ 66 tài sản, các trạng thái, báo cáo, bàn giao và kiểm kê.
- Giảng viên: lập báo hỏng và xem hai phiếu do tài khoản giảng viên tạo; thử truy cập phiếu người khác để kiểm tra giới hạn.
- Kỹ thuật viên: xem và cập nhật các việc được phân công trong cây khoa CNTT.
- Tài khoản khoa/kiểm kê: phạm vi khoa CNTT, không tự thấy tài sản thuộc khoa Kỹ thuật.
- Kiểm kê phòng 101: có dòng thiếu, hỏng, chưa ghi nhận, ảnh và thiết bị thừa chưa xử lý để thử các bước đối chiếu/chốt.
- Kiểm kê phòng 109: có dòng đã chuyển ra và ảnh được giữ trong mục lưu trữ.

Kiểm thử hồi quy `WebDatasetLoadsThroughApiAndCanResumeWithoutDuplicateBusinessRecords` chạy toàn bộ bộ nạp trên DB SQL Server kiểm thử riêng, kiểm tra số lượng/liên kết và chạy lại không trùng bản ghi.

Các file SQL dùng UTF-8; luôn truyền `-f 65001` khi chạy bằng sqlcmd để giữ đúng tiếng Việt.


## Tên hiển thị

Sau khi nạp, có thể chạy `sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/normalize-display-names.sql` để bỏ hậu tố dùng thử/kiểm thử ở tên tài khoản, đơn vị, phòng, đợt kiểm kê và tiền tố ở nội dung phiếu. Sáu thiết bị tiếp nhận được đặt tên dễ đọc. Lệnh dùng transaction và khóa nghiệp vụ, cập nhật version, từ chối đổi tên thiết bị tiếp nhận nếu đã có dòng kiểm kê. Chạy lại không đổi các dòng đã chuẩn hóa. Giữ email đăng nhập, mật khẩu, ID, mã WEB, các chứng từ gốc, ghi chú nhận diện dữ liệu tổng hợp và audit. Bộ nạp gốc vẫn dùng nhãn để nhận diện kịch bản; không tự phát lại các bước đã hoàn thành sau khi đổi tên.


## Mã nghiệp vụ

`tools/sql/normalize-business-codes.sql` đổi mã tài sản WEB-TS-001…060 thành TS-001…060, WEB-TN-001…006 thành TS-061…066; phòng WEB-P101…112 thành P-101…112. Mã đơn vị: KHOA_DEMO → K_CNTT, BM_DEMO → BM_HTTT, WEB_CNPM → BM_CNPM, WEB_MMT → BM_MMT, WEB_THIETBI → T_THIETBI, WEB_KT → K_KYTHUAT, WEB_COKHI → BM_COKHI. Giữ TRUONG và mã đơn vị hồ sơ công khai gốc.

Dừng API trước khi chạy, sao lưu và phục hồi thử, sau đó `sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/normalize-business-codes.sql`. Script cập nhật scope vai trò, quan hệ đơn vị, phạm vi kiểm kê JSON và version snapshot còn khớp; giữ nguyên các chênh lệch cũ và lịch sử. Khóa ngoại không bị tắt. Mã đích trùng sẽ rollback, không tự gộp. Email và mật khẩu giữ nguyên. Khởi động lại API và đăng nhập lại để tải mã quyền mới.

Sau khi đổi mã không dùng bộ nạp/checkpoint ban đầu để nạp thêm hoặc chạy lại; bộ nạp đó chỉ dùng cho dữ liệu trước chuẩn hóa. Dữ liệu tổng hợp vẫn được nhận diện bằng ghi chú, liên kết nguồn và audit ánh xạ mã.
