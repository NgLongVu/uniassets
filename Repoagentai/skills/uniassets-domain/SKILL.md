---
name: uniassets-domain
description: "Implement or review UniAssets authorization and asset, transfer, repair, inventory and reporting workflows, including migration to .NET, Angular, SQL Server and Redis. Use for business logic and cross-module changes."
---

# UniAssets — quy tắc nghiệp vụ và kiểm thử

Nội dung đặc thù được tổng hợp từ yêu cầu và review dự án, không phải nghiệp vụ có sẵn trong hai repo nguồn. Khi yêu cầu mới thay đổi chính sách, cập nhật quy tắc và test tương ứng thay vì giữ hành vi cũ một cách máy móc.

## Bất biến dữ liệu và quyền

- Đơn vị tổ chức khác phòng vật lý. Một đơn vị tối đa một cha, không chu trình; một phòng có đơn vị phụ trách; một tài sản có đơn vị quản lý và tối đa một phòng hiện tại, có thể chưa bố trí.
- Người phụ trách phòng được chọn từ danh sách nhân sự trong phạm vi `rooms.read` của người phân công, có thể thuộc đơn vị khác với phòng. Vẫn cần quyền tạo/sửa phòng ở đơn vị đích; phân công không tự chuyển đơn vị nhân sự hoặc cấp quyền đăng nhập.
- Đơn vị quản lý tài sản độc lập với đơn vị phòng. Đặt chung phòng không tự cấp quyền xem/sửa; tài sản chưa có phòng vẫn thuộc phạm vi đơn vị quản lý.
- Grant gồm role + đơn vị + all/self/subtree. Kiểm tra quyền hành động, scope, ownership/assignment và trạng thái; quyền đọc không kéo theo quyền ghi. Không dùng thứ tự role để quyết định bảo mật.
- Trưởng khoa mặc định đọc/báo cáo trong cây khoa; cán bộ bộ môn quản lý trong scope được giao; người kiểm kê không tự sửa hồ sơ để làm khớp; giảng viên chỉ theo dõi báo hỏng của mình; kỹ thuật viên chỉ cập nhật việc được giao.
- Manager không được tự nâng quyền, đặt lại mật khẩu admin hoặc tạo role/scope mạnh hơn khả năng được phép cấp. Kiểm tra quyền trên cả đối tượng và giá trị đích của yêu cầu.

## Luồng nghiệp vụ

- **Tài sản:** thay đổi tình trạng có lý do và lịch sử; đổi vị trí/đơn vị qua bàn giao. Không xóa hồ sơ có liên kết/lịch sử cần giữ; ngừng sử dụng là trạng thái riêng.
- **Bàn giao:** chỉ tài sản đủ điều kiện mới lập phiếu; tối đa một phiếu pending/tài sản. Khi xác nhận, kiểm tra lại vị trí/đơn vị gốc và tình trạng. Chỉ đơn vị nhận có quyền tương ứng được nhận; hủy và xác nhận phải loại trừ nhau tại DB.
- Thiết bị đã ngừng sử dụng được bàn giao vào phòng loại kho và giữ nguyên tình trạng. Danh sách chờ nhận chỉ gồm phiếu còn chờ mà người xem có cả quyền đọc và quyền xác nhận ở đơn vị đích.
- Phiếu bàn giao đã xác nhận: chỉnh metadata theo chính sách và audit; sửa đích ảnh hưởng tài sản phải yêu cầu quyền xác nhận và kiểm tra không có nghiệp vụ tiếp theo. Không cho quyền sửa thông thường trở thành cách tự xác nhận. Xóa phiếu không tự đảo ngược vị trí hiện tại.
- **Sửa chữa:** mặc định new → received → progress → waiting → done. Rejected cần quyền và lý do tại trạng thái được quy định; trả waiting về progress cần lý do. Chốt chuyển trạng thái được phép trước triển khai; mọi nhánh ngoại lệ phải tường minh.
- Chỉ người có repairs.assign được phân công; repairs.update cập nhật việc được giao theo scope; repairs.confirm xác nhận hoàn tất trong scope. Done/rejected là trạng thái kết thúc, không mở lại qua endpoint tiến độ.
- Kiểm tra các phiếu sửa chữa còn mở trước khi đưa thiết bị về good. Không để từ chối phiếu hoặc sửa phiếu cũ làm trạng thái thiết bị mâu thuẫn; sự cố phòng không gắn tài sản vẫn là phiếu hợp lệ.
- Kỹ thuật viên được giao có thể đổi trực tiếp tình trạng good/broken/repair/retired của thiết bị qua phiếu đang mở, có lý do và phiên bản của phiếu lẫn thiết bị. Phiếu thiết bị mới cần PDF giao đi sửa, lưu người giao và phòng gốc. Kết quả good/retired chuyển sang chờ trả. Chỉ người có quyền repairs.confirm ở đơn vị mới ghi nhận trả bằng PDF, và phiếu lúc đó mới hoàn tất. Phiếu cũ và sự cố phòng dùng luồng xác nhận cũ.
- **Kiểm kê:** snapshot danh sách theo phòng và scope được cấp; self không tự mở rộng thành toàn cây. Chặn tài sản nằm trong các đợt mở trùng nhau theo chính sách đã chọn, kể cả request tạo đồng thời.
- Lưu nháp giữ ghi nhận, ảnh và lịch sử. Đồng bộ không làm mất dòng đã lưu: lưu/archive theo ID ổn định. Chốt yêu cầu đủ dòng, không còn thiết bị thừa/chênh lệch chưa xử lý và khớp hồ sơ hiện tại; sau chốt khóa cả kết quả và ảnh.
- Scope đọc/ghi áp dụng từng dòng kiểm kê, không chỉ header phiếu. Lưu dòng + trạng thái + audit trong một transaction; ảnh cần xử lý lỗi giữa file storage và DB để không để metadata trỏ file mất.
- **Báo cáo:** thống kê/danh sách/export dùng cùng scope và filter; báo cáo sửa chữa bao gồm sự cố phòng khi phạm vi báo cáo yêu cầu. Quy định rõ chi phí dự kiến/đã xác nhận và tránh cộng trùng.

## Ma trận kiểm thử tối thiểu theo thay đổi

| Trường hợp | Kết quả cần đạt |
|---|---|
| Manager đổi mật khẩu/khóa admin hoặc tự cấp scope lớn hơn | Bị từ chối |
| Giảng viên gọi chi tiết/sửa/xóa phiếu người khác cùng đơn vị | Bị từ chối dù đoán được ID |
| Kỹ thuật viên sửa phiếu chưa được giao hoặc mở lại done | Bị từ chối |
| Role A đọc khoa X, role B sửa bộ môn Y | Chỉ sửa Y, không kế thừa scope X |
| Grant kiểm kê self và cây đơn vị có tài sản con | Không tự đọc/ghi tài sản con |
| Hai request xác nhận/hủy cùng phiếu | Một kết quả hợp lệ, bên còn lại nhận conflict |
| Chốt kiểm kê cùng lúc tài sản đổi vị trí/tình trạng | Không chốt snapshot lỗi thời |
| DB lỗi ở giữa lưu kiểm kê hoặc đồng bộ | Rollback toàn bộ, giữ kết quả/ảnh trước đó |
| Sửa role/khóa user rồi request tiếp theo, cache còn dữ liệu | Quyền mới áp dụng, không dùng cache để vượt quyền |
| Cùng filter cho summary, danh sách và export | Tổng, scope và bản ghi đối chiếu được |

Chọn test liên quan tác động thực tế; dùng SQL Server/Redis test riêng cho race, transaction và cache, không chạm dữ liệu thật. Giữ một số E2E API thật cho đăng nhập → thao tác → tải lại → kiểm tra dữ liệu lưu.

## Khi chuyển stack

1. Lập mapping bảng/ID, role-permission-scope và contract API; phân loại hành vi cần giữ và lỗi cần sửa.
2. Xây ASP.NET Core + SQL Server từ xác thực/cơ cấu đến từng module, có kiểm thử scope/trạng thái và transaction trước nối UI.
3. Chuyển Angular theo feature, kết nối API thật; không dùng dữ liệu mock/localStorage làm nguồn tài khoản, quyền hoặc nghiệp vụ.
4. Thêm Redis cho truy vấn đã đo; không phụ thuộc Redis để bảo đảm chốt/bàn giao đúng.
5. Diễn tập import trên bản sao, đối chiếu số bản ghi, FK, trạng thái, tổng tiền, ảnh và quyền. Giữ hash hiện có nếu có cơ chế verifier chuyển tiếp an toàn hoặc dùng reset flow; không lấy mật khẩu thuần làm dữ liệu chuyển đổi.
6. Cutover có backup/khả năng phục hồi; không dual-write tự phát và không thay DB thật khi chưa có yêu cầu triển khai. Ứng dụng kết nối SQL Server độc lập với cửa sổ SSMS; SSMS chỉ là công cụ quản trị.
