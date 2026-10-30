# Rà soát logic và UI — 30/10/2026

## Kết luận trong phạm vi local

UI hiện phù hợp để kiểm thử các luồng quản trị trên desktop, có sidebar theo quyền, panel theo ngữ cảnh và bộ lọc tài sản giữ trong URL. Mobile không tràn ngang toàn trang; bảng nghiệp vụ rộng, đặc biệt kiểm kê, vẫn cần cuộn ngang trong bảng.

Đợt rà soát đã phát hiện và sửa:

1. **Mất bản nháp giữa nhiều form trong một panel.** Tài sản và sửa chữa nay xác nhận rõ phần chưa lưu sẽ bị bỏ trước khi lưu form khác. Tài khoản xác nhận khi chuyển giữa Thông tin/Vai trò/Bảo mật, đồng thời bảo vệ vai trò đang nhập chưa thêm vào danh sách.
2. **Trạng thái sửa chữa ban đầu không khớp quyền theo đơn vị.** Giá trị chọn lấy từ các chuyển trạng thái thực sự được phép trên phiếu; quyền xác nhận ở đơn vị khác không chọn nhầm Hoàn tất. Không hiện cập nhật tiến độ cho người không được giao và không có quyền phân công. Lý do bắt buộc cho các chuyển trạng thái mà backend yêu cầu; phiếu từ chối có bước trạng thái rõ.
3. **Form tài sản cho chọn thay đổi đơn vị dù API cấm.** Đơn vị được khóa khi sửa hồ sơ hiện có; khi tạo mới vẫn chọn được. Form cập nhật thông tin/tình trạng hiển thị theo scope của chính tài sản.
4. **Số liệu kiểm kê dễ gây hiểu nhầm.** Tách thiết bị thừa chưa xử lý khỏi số dòng chênh lệch. Tối ưu tra cứu tình trạng đối chiếu bằng Map và cache danh sách active, tránh lọc lại toàn danh sách cho từng dòng.

5. **Bộ lọc mobile bị co hẹp dù trang không tràn.** Sửa thứ tự CSS responsive, xếp bộ lọc theo chiều dọc, giữ độ rộng đọc được cho cột bảng và thêm hướng dẫn cuộn ngang. Kiểm thử đo độ rộng ô tìm/lọc, không chỉ đo scrollWidth toàn trang.

## Bằng chứng kiểm tra

- `web/src/app/features/operations/workflow-regressions.spec.ts`: 9 bài mới cho quyền theo đơn vị, chuyển trạng thái, lý do, bản nháp nhiều form, tab tài khoản và thiết bị thừa.
- `web/tests/ui-flow.cjs`, `operations-flow.cjs`: bổ sung kiểm tra panel thật, khóa đơn vị tài sản và bảo vệ bản nháp khi đổi form/tab. Các luồng ghi chạy trên PostgreSQL test riêng.
- `tools/test-dotnet.ps1`: production build + 18 Angular tests + 12 domain tests + 34 integration/browser tests (64 ca đạt sau tối ưu lookup).
- Kiểm tra đọc dữ liệu phát triển theo 7 vai trò và kích thước 375/768/1440 px. Không sửa dữ liệu nghiệp vụ phát triển. Ảnh tại `.local/verification/studio-*.png`.

Các kiểm tra local không thay thế đánh giá tải lớn hay diễn tập triển khai production. Ngày 30/10/2026 đã khởi tạo Git local theo yêu cầu người dùng, sau khi loại trừ dữ liệu và cấu hình local.

## Rà soát sau tối ưu lookup

- Thay tải toàn danh mục bằng tìm kiếm/phân trang server, giới hạn từ khóa và page size; ID đã lưu không vượt được phạm vi quyền.
- Bổ sung hồi quy cho phản hồi cũ, giữ nhãn đã chọn khi đổi trang, không làm bẩn form khi tìm, thử lại khi tìm kiếm hoặc tải ID cũ thất bại. Kiểm tra Unicode tiếng Việt trên PostgreSQL locale C.
- Kiểm tra đọc lại 7 vai trò với DB phát triển; bộ số liệu 30 tài sản vẫn giữ nguyên. Kiểm tra thêm panel bàn giao ở 375 px, tìm tài sản đúng trạng thái, lỗi 503/thử lại và đóng panel sau tìm kiếm mà không hiện cảnh báo mất bản nháp. Các kiểm tra này không ghi nghiệp vụ vào DB phát triển.
- Đo đọc local với 5.001 tài sản + 5.001 phòng trên DB test riêng: 20 request tuần tự sau warm-up, p50 khoảng 7,45 ms, p95 khoảng 18,35 ms; thử 8 request đọc đồng thời mỗi danh mục. Không suy ra sức chịu tải production hoặc hiệu năng ghi từ số đo này. Chưa thêm Redis cho lookup.
- Ảnh bổ sung: `.local/verification/lookup-transfer-desktop.png`, `lookup-transfer-mobile.png`; số đo tại `lookup-benchmark.json`.
