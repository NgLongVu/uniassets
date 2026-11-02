# Thu chi theo thời gian

Trong **Báo cáo → Thu chi theo thời gian**, chọn Tháng/Năm hoặc Khoảng ngày, sau đó chọn đơn vị, phòng, loại Thu/Chi và **Xem thu chi**. Bộ lọc đơn vị bao gồm các đơn vị con, nhưng luôn giao với phạm vi quyền đọc báo cáo. Các mốc từ/đến đều được tính, ngày thanh toán dùng kiểu SQL `date`, không bị lệch ngày do đổi múi giờ.

Màn hình hiển thị Tổng thu, Tổng chi, Thu trừ chi, phân bổ theo nhóm và danh sách phân trang. Số tổng dùng toàn bộ bản ghi phù hợp, không chỉ trang hiện tại. Xuất Excel thu chi dùng bộ lọc đã áp dụng đang hiển thị, không dùng các trường vừa sửa nhưng chưa bấm Xem. Khoản bị hủy không nằm trong tổng và file xuất.

## Ghi nhận và sửa sai

- **Ghi nhận thu chi** dành cho người có `finance.record` trong đơn vị đích. Bắt buộc ngày đã thanh toán (không trong tương lai), số tiền dương tối đa hai chữ số thập phân, số phiếu, nội dung và đơn vị. Phòng là tùy chọn và phải thuộc đơn vị ghi nhận. Có trường đối tác và mã tài sản/phiếu tham chiếu.
- Nhóm Chi gồm Mua sắm, Sửa chữa, Bảo trì, Khác. Nhóm Thu gồm Thu thanh lý, Kinh phí tiếp nhận, Khác.
- Mỗi số phiếu đang có hiệu lực là duy nhất theo đơn vị và loại Thu/Chi. Nếu cùng hóa đơn cần chia nhiều dòng, dùng số phiếu/dòng riêng để đối chiếu.
- Gửi lại cùng request ID/nội dung/người ghi không tạo thêm khoản. ID đã được dùng cho nội dung khác hoặc khoản đã hủy trả 409.
- **Hủy ghi nhận** yêu cầu `finance.cancel`, đúng đơn vị, đúng phiên bản và lý do ít nhất năm ký tự. Không sửa số tiền/ngày âm thầm; khi sai, hủy khoản cũ và ghi lại khoản đúng. Hồ sơ hủy và audit vẫn giữ trong database.

## Dữ liệu và quyền

`CashflowEntries` là sổ ghi nhận thực thu/thực chi do người có quyền nhập, không phải kết nối ngân hàng. Không tự coi `Assets.Price`, `RepairTickets.Cost` hay `AssetDisposals.Proceeds` là tiền đã thanh toán. Dữ liệu cũ thiếu ngày/chứng từ thanh toán không được tự chuyển thành dòng tiền; phải đối soát chứng từ rồi ghi nhận. Vì vậy báo cáo trống nghĩa là chưa có khoản phù hợp được ghi nhận, không chứng minh thực tế chưa phát sinh thu/chi.

Người có `reports.read` xem theo phạm vi quyền; xuất Excel cần thêm `reports.export`. File dùng đúng tập khoản đang được phép xem. Nếu quyền xuất hẹp hơn tập khoản của bộ lọc, API yêu cầu thu hẹp đơn vị thay vì xuất thiếu hoặc đưa thêm dữ liệu ngoài báo cáo. Hai quyền ghi/hủy mới mặc định chỉ được thêm vào vai trò admin; quản trị viên có thể phân quyền phù hợp qua chức năng quản lý vai trò hiện có. Migration không thay mật khẩu, tài khoản, grant hay quyền tùy chỉnh khác, không seed khoản thu chi mô phỏng.

API: `GET /api/v1/reports/cashflow`, `GET /api/v1/reports/cashflow/export`, `POST /api/v1/reports/cashflow`, `POST /api/v1/reports/cashflow/{id}/cancel`. Báo cáo và xuất đọc bằng transaction SNAPSHOT, không cache tổng tiền. Ghi/hủy dùng khóa giao dịch và lưu audit cùng transaction. Excel dùng ô text cho nội dung người nhập để tránh thực thi công thức.
