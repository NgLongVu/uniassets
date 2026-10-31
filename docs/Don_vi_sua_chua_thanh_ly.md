# Đơn vị, phòng, sửa chữa và thanh lý

## Cơ cấu và thiết bị trong phòng

- Có các loại đơn vị: trường, khoa, bộ môn, trung tâm trực thuộc khoa, phòng ban và nhóm. Trung tâm phải có khoa làm cha; phòng ban có đơn vị cấp trên. Không đổi loại một khoa còn trung tâm trực thuộc thành loại khác.
- Chọn khoa trong Đơn vị & phòng để xem phòng của khoa và các bộ môn/trung tâm bên dưới. Backend vẫn lọc phạm vi được xem trước khi phân trang. Những màn hình khác giữ bộ lọc đơn vị chính xác mặc định.
- Cây có nút mở/thu gọn từng cấp và tải phòng trực thuộc khi mở nhánh. Mỗi phòng hiện người phụ trách và số thiết bị được phép xem; nhấp phòng để mở chi tiết. Bảng phòng có cột riêng cho người chịu trách nhiệm và thiết bị. Các nút Thêm trung tâm/Thêm phòng ban điền trước loại đơn vị.
- API `GET /api/v1/structure/tree` bổ sung tổ tiên để thể hiện đường dẫn cho người dùng phạm vi hẹp; tổ tiên chỉ là ngữ cảnh, không cấp thêm quyền và không lộ số phòng ngoài phạm vi. `GET /api/v1/structure/rooms` phân trang phòng cùng người phụ trách và số thiết bị theo quyền riêng của người xem; số thiết bị trả về null nếu không có quyền đọc tài sản.
- Form phòng có bộ lọc khoa/khối quản lý, sau đó chọn đơn vị phụ trách với đường dẫn phân cấp. Thay đơn vị sẽ xóa lựa chọn người phụ trách cũ để tránh lưu nhầm người của đơn vị khác.
- Mỗi phòng có thể gắn một người phụ trách: mã nhân sự, họ tên, chức trách và tài khoản liên hệ nếu đã liên kết. Nếu chưa phân công, giao diện ghi rõ. Người phụ trách phòng khác kỹ thuật viên xử lý phiếu sửa chữa.
- Nút **Xem thiết bị / phụ trách** đọc danh sách tài sản hiện có trong phòng và thông tin người phụ trách. Quyền đọc phòng không tự cấp quyền đọc tài sản của đơn vị khác đang đặt chung phòng. Bố trí thiết bị vẫn qua phiếu bàn giao và xác nhận, không sửa vị trí trực tiếp.

## Kỹ thuật viên tiếp nhận và xử lý

1. Người dùng báo sự cố; tài sản chuyển sang Hỏng nếu chưa có việc sửa đang xử lý.
2. Kỹ thuật viên thấy các phiếu mới chưa phân công trong phạm vi của mình. **Tiếp nhận sửa chữa** tự gán người đang đăng nhập, chuyển phiếu sang Đã phân công và tài sản sang Đang sửa. Người quản lý vẫn có thể phân công qua chức năng hiện có.
3. Trong **Xem / xử lý**, kỹ thuật viên chọn Đang xử lý, ghi kết quả/chi phí, sau đó gửi Chờ xác nhận. Chỉ người được giao hoặc người có quyền quản lý sửa chữa tương ứng được cập nhật. Không được sửa phiếu người khác bằng cách biết ID.
4. Người có `repairs.confirm` xác nhận Hoàn tất. Tài sản về Hoạt động tốt chỉ khi không còn phiếu mở khác; nếu còn, tình trạng tiếp tục phản ánh công việc chưa kết thúc. Phiếu kết thúc không mở lại.

Tiếp nhận dùng transaction và khóa phiếu/tài sản/phòng. Hai kỹ thuật viên cùng nhận một phiếu chỉ có một người thành công; người còn lại nhận HTTP 409 để tải lại. Danh sách có nút Làm mới, chưa có thông báo đẩy thời gian thực.

### Cập nhật trực tiếp tình trạng thiết bị

Theo yêu cầu bổ sung, phiếu đang giao cho kỹ thuật viên có mục **Cập nhật tình trạng thiết bị**, riêng với mục Tiến độ phiếu sửa chữa. Kỹ thuật viên được giao (hoặc người phân công trong phạm vi) chọn Hoạt động tốt, Hỏng, Đang sửa chữa hoặc Ngừng sử dụng và nhập lý do tối thiểu năm ký tự. Không cấp quyền sửa mọi tài sản cho kỹ thuật viên.

Endpoint `POST /api/v1/tickets/{id}/asset-status` kiểm tra quyền, người được giao, phạm vi và phiên bản của cả phiếu lẫn thiết bị. Hoạt động tốt/Ngừng sử dụng kết thúc chính phiếu đang xử lý; chỉ cho phép khi không còn phiếu mở khác. Đang sửa chữa đưa phiếu sang Đang xử lý. Hỏng giữ phiếu mở; nếu đang Chờ xác nhận thì trả về Đang xử lý để tiếp tục chẩn đoán. Khi có công việc khác đang được sửa, không thể đổi thiết bị thành Hỏng để che mất tình trạng đang sửa. Bàn giao/thanh lý pending và thiết bị đã thanh lý bị chặn. Thay đổi thiết bị, phiếu và audit cùng transaction; phiếu đã kết thúc không được mở lại. API tiến độ `/progress` vẫn giữ bước xác nhận của người có `repairs.confirm`.

## Thanh lý

- Có menu và bảng `AssetDisposals`, tách khỏi tình trạng Ngừng sử dụng.
- Quyền: admin/manager đọc, lập, xác nhận và hủy; cán bộ bộ môn đọc/lập/hủy trong phạm vi; trưởng khoa đọc trong phạm vi. Không suy rộng quyền đọc thành quyền xác nhận.
- Lập đề nghị chọn tài sản và lý do, giữ phiên bản tài sản tại thời điểm lập. Chỉ tài sản đã đối soát, không đang sửa hoặc đã thanh lý mới hợp lệ; chặn khi còn sửa chữa, bàn giao hoặc kiểm kê mở. Mỗi tài sản chỉ có một đề nghị pending.
- Xác nhận cần số quyết định và giá trị thu hồi không âm. Kiểm tra lại phiên bản và điều kiện nghiệp vụ trong cùng transaction. Tài sản chuyển sang **Đã thanh lý**, gỡ vị trí phòng, giữ đơn vị, nguyên giá, hồ sơ và lịch sử. Không thể mở lại, sửa hồ sơ hoặc tạo báo hỏng qua các API thông thường.
- Đề nghị pending có thể hủy, không thay đổi tình trạng/vị trí tài sản. Đề nghị đã xử lý không được xác nhận/hủy lại. Khi tài sản đã thay đổi sau lúc lập, hủy và lập lại để đối chiếu trước khi xác nhận.
- Đề nghị pending chặn bàn giao mới, báo hỏng mới và đổi tình trạng. Nếu phát sinh kiểm kê sau lúc lập thì bước xác nhận tiếp tục kiểm tra và từ chối; không tự chốt hoặc sửa kết quả kiểm kê.
- Tổng quan, báo cáo và Excel hiển thị riêng Đã thanh lý; không cộng trạng thái này vào Hoạt động tốt. Nguyên giá báo cáo là tổng hồ sơ theo bộ lọc, có thể bao gồm hồ sơ thanh lý khi không lọc tình trạng.

## Cập nhật database

Migration `StructureRepairsAndDisposals` bổ sung bảng, ràng buộc, trigger generation và quyền thanh lý cho các vai trò chuẩn đang có; không reset tài khoản, sửa grant hiện có hoặc tự tạo phiếu thanh lý. Tạo bản sao lưu trước khi migration database dùng chung. Kiểm thử dùng database `uniassets_test_<GUID>` riêng.

Server máy hiện tại được chọn qua `.local/sqlserver-development.json`: `DESKTOP-RT1K5NV\SQLEXPRESS`, database `UniAssets`. Không đưa cấu hình riêng hoặc thông tin đăng nhập vào Git.
