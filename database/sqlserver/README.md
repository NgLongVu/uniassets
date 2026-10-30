# Thiết kế cơ sở dữ liệu UniAssets cho SQL Server

Máy chủ của bạn: `DESKTOP-RT1K5NV\SQLEXPRESS`
Database dự kiến: `UniAssets`
Môi trường: SQL Server 2016 trở lên; máy cục bộ đã kiểm tra là SQL Server 2022.

Đây là bộ thiết kế và script để bạn tạo bảng bằng SSMS. Backend hiện hỗ trợ SQL Server qua Windows Authentication, cấu hình trong `.env`. Các script này chỉ tạo cấu trúc/danh mục, không sao chép dữ liệu SQLite cũ. Xem `docs/Ket_noi_SQL_Server.md` để chạy website.

## Cách chạy trong SSMS

1. Mở SSMS, chọn **Database Engine**, nhập server `DESKTOP-RT1K5NV\SQLEXPRESS`.
2. Chọn **Windows Authentication** nếu tài khoản Windows của bạn được cấp quyền. Nếu dùng SQL Server Authentication, dùng tài khoản của bạn, không cần gửi mật khẩu vào chat.
3. Mở và chạy toàn bộ file `00_create_database.sql` bằng **Execute** hoặc **F5**. Script tạo `UniAssets` nếu chưa tồn tại.
4. Mở và chạy `01_schema.sql`. Script tạo 16 bảng, khóa ngoại, CHECK và index trong một giao dịch. Nếu phát hiện bảng UniAssets đã tồn tại, script dừng và không ghi đè.
5. Mở và chạy `02_reference_data.sql` để nạp 7 vai trò, 42 quyền và 9 đơn vị mẫu. Không tạo tài khoản, mật khẩu hoặc tài sản mẫu.
6. Chạy `03_example_queries.sql` để xem danh sách bảng, quyền và ví dụ lọc thiết bị theo khoa/phòng.
7. Trong Object Explorer, chọn **Databases → UniAssets → Tables → Refresh** để thấy các bảng.

Các file đã có `USE [UniAssets]`; không cần tự chọn database bằng menu trước mỗi file. Nếu dùng tên database khác, sửa các lệnh `USE` và tên database trong file 00 trước khi chạy.

Không chạy `01_schema.sql` lên một database UniAssets đã có bảng cần giữ. File 01 không phải script nâng cấp schema hiện hữu. File 02 chỉ cấp bộ quyền mặc định cho vai trò vừa được tạo; chạy lại không tự cấp lại quyền đã bị thu hồi khỏi vai trò hiện có.

## Danh sách bảng

| Nhóm | Bảng | Mục đích |
| --- | --- | --- |
| Tổ chức | Units | Trường, khoa, bộ môn, trung tâm, phòng ban; cây đơn vị qua parent_id |
| Tài khoản | Users | Họ tên, email duy nhất, mật khẩu băm, trạng thái tài khoản |
| Phân quyền | Roles | Bảy vai trò nghiệp vụ |
| Phân quyền | Permissions | Các quyền xem, thêm, sửa, xóa, xác nhận, xuất báo cáo |
| Phân quyền | RolePermissions | Quan hệ nhiều quyền cho một vai trò |
| Phân quyền | UserRoleAssignments | Gắn tài khoản, vai trò và phạm vi đơn vị trong cùng một bản ghi |
| Xác thực | Sessions | Phiên đăng nhập, token băm, thời hạn và thu hồi |
| Nhật ký | AuditLogs | Ai thực hiện hành động gì, với đối tượng nào, khi nào |
| Địa điểm | Rooms | Phòng vật lý và đơn vị phụ trách chính |
| Thiết bị | Assets | Mỗi dòng là một thiết bị, đơn vị quản lý và vị trí hiện tại |
| Thiết bị | AssetHistory | Lịch sử từng thiết bị |
| Bàn giao | Transfers | Phiếu bàn giao hoặc điều chuyển một thiết bị |
| Sửa chữa | Tickets | Báo hỏng, người gửi, kỹ thuật viên, tiến độ, kết quả, chi phí |
| Kiểm kê | Inventories | Đợt kiểm kê, phòng, phạm vi khoa, người kiểm và xác nhận |
| Kiểm kê | InventoryItems | Danh sách đối chiếu và ghi nhận thực tế từng thiết bị |
| Kiểm kê | InventoryAudits | Snapshot từng lần ghi nhận để giữ nguyên lịch sử |

Các tên bảng và cột chính bám theo schema SQLite hiện tại để giảm công việc ánh xạ khi chuyển backend. `building`, `category` vẫn là trường mô tả của phòng/thiết bị; chưa tách danh mục tòa nhà và loại thiết bị thành bảng riêng trong phạm vi này. Báo cáo được tổng hợp từ dữ liệu nguồn, không cần bảng lưu các số tổng hợp dễ bị lệch.

## Sơ đồ quan hệ

```mermaid
erDiagram
    Units o|--o{ Units : parent_id
    Users ||--o{ UserRoleAssignments : user_id
    Roles ||--o{ UserRoleAssignments : role_id
    Units o|--o{ UserRoleAssignments : unit_id
    Roles ||--o{ RolePermissions : role_id
    Permissions ||--o{ RolePermissions : permission_id
    Users ||--o{ Sessions : user_id
    Users o|--o{ AuditLogs : user_id
    Units ||--o{ Rooms : unit_id
    Units ||--o{ Assets : unit_id
    Rooms o|--o{ Assets : room_id
    Assets ||--o{ AssetHistory : asset_id
    Assets ||--o{ Transfers : asset_id
    Assets o|--o{ Tickets : asset_id
    Rooms ||--o{ Tickets : room_id
    Users o|--o{ Tickets : tech_id
    Rooms ||--o{ Inventories : room_id
    Units ||--o{ Inventories : scope_unit
    Inventories ||--o{ InventoryItems : inventory_id
    Assets ||--o{ InventoryItems : asset_id
    Inventories ||--o{ InventoryAudits : inventory_id
```

Sơ đồ rút gọn các quan hệ chính; toàn bộ khóa ngoại nằm trong file 01, gồm cả đơn vị/phòng đi và đến của phiếu, người tạo, người xác nhận, người kiểm kê và người ghi lịch sử.

## Quy tắc đơn vị và phòng

- `Units.parent_id` biểu diễn cây tổ chức. Chỉ có một đơn vị loại `school`.
- `Rooms.unit_id` là đơn vị phụ trách chính của phòng.
- `Assets.unit_id` là đơn vị quản lý thiết bị; `Assets.room_id` chỉ là vị trí vật lý và có thể NULL.
- Một phòng có thể chứa thiết bị của nhiều đơn vị. Không ràng buộc `Assets.unit_id` phải bằng `Rooms.unit_id`.
- Trưởng khoa có vai trò `faculty` và phạm vi `subtree` tại khoa của mình. Tìm các đơn vị con, lấy tài sản theo `Assets.unit_id`, rồi mới lọc `room_id`.
- Ví dụ: thiết bị của bộ môn CNPM đặt tại phòng do phòng Hành chính phụ trách vẫn thuộc phạm vi xem của khoa CNTT. Thiết bị khoa Kinh tế đặt trong phòng máy CNTT không vì vậy mà trở thành tài sản khoa CNTT.

## Quy tắc tài khoản và phạm vi quyền

Không lưu một cột `role` trực tiếp trên Users. Tài khoản có thể có nhiều dòng UserRoleAssignments, mỗi dòng giữ một vai trò cùng phạm vi tương ứng.

| scope_type | unit_id | Ý nghĩa |
| --- | --- | --- |
| all | NULL | Toàn trường |
| self | Bắt buộc có | Chỉ đúng đơn vị này |
| subtree | Bắt buộc có | Đơn vị này và toàn bộ đơn vị con |

`self` trong schema này là phạm vi đơn vị hiện tại theo quy ước backend đang có, không có nghĩa là yêu cầu do chính tài khoản tạo. Quy tắc giảng viên chỉ sửa báo hỏng của mình phải kiểm tra thêm `Tickets.sender_id`; kỹ thuật viên xử lý việc được giao phải kiểm tra `Tickets.tech_id` ở backend.

Phân quyền truy vấn: từ một bản ghi UserRoleAssignments, nối RolePermissions và Permissions để xác định quyền cùng phạm vi của chính lần cấp đó. Không trộn quyền từ vai trò A với phạm vi của vai trò B. File 03 có ví dụ đọc tài sản theo tài khoản đã xác thực và bộ lọc phòng.

Không tạo tài khoản quản trị bằng cách chép một mật khẩu thuần vào `password_hash`. Tạo hash qua backend bằng thuật toán phù hợp rồi mới ghi database. Không có tài khoản hoặc mật khẩu mặc định trong bộ SQL này.

## Trạng thái và kiểu dữ liệu

| Đối tượng | Giá trị |
| --- | --- |
| Users.status | active, disabled |
| Units.type | school, faculty, department, center, office, group |
| Assets.status | good, broken, repair, stopped |
| Transfers.status | pending, confirmed, cancelled |
| Tickets.status | new, received, progress, waiting, done, rejected |
| InventoryItems.result | NULL khi chưa kiểm; present, missing, wrong, broken |
| InventoryItems.actual_status | NULL khi chưa ghi; good, broken, repair, stopped |

- `NVARCHAR` lưu tiếng Việt, ID dùng `NVARCHAR(64)` để giữ được mã kiểu CNTT, A101, TS-001 và ID sinh từ backend.
- Email dùng đối chiếu không phân biệt hoa/thường và UNIQUE; backend vẫn cần trim, chuẩn hóa, kiểm tra định dạng.
- Tiền dùng `DECIMAL(18,2)`, không dùng số thực `REAL` của SQLite.
- Ngày mua, bảo hành dùng `DATE`; thời điểm dùng `DATETIME2(3)`, mặc định UTC. Giao diện chuyển sang múi giờ Việt Nam khi hiển thị.
- `row_version` trên Assets là dấu phiên bản để backend phát hiện cập nhật đồng thời; không phải cột thời gian.
- `updated_at` chỉ có giá trị mặc định khi INSERT, backend phải cập nhật trường này khi UPDATE.
- Ghi nhận chưa có kết quả dùng NULL, không dùng chuỗi rỗng trong các cột trạng thái, khóa ngoại và ngày giờ.

## Ràng buộc được thực hiện bởi database

- Khóa chính, khóa ngoại và email duy nhất.
- Không tự đặt đơn vị làm cha của chính nó; chỉ một trường làm gốc.
- Mã trạng thái phải thuộc danh sách hợp lệ; tiền không âm; sức chứa dương; ngày bảo hành không trước ngày mua.
- Một tài khoản không được cấp trùng vai trò/phạm vi/đơn vị.
- Quyền phạm vi self/subtree không được thiếu đơn vị; việc xóa đơn vị không tự biến quyền thành toàn trường.
- Một thiết bị có tối đa một phiếu bàn giao đang chờ xác nhận.
- Phiếu đã xác nhận và đợt kiểm kê đã chốt phải có người và thời điểm xác nhận.
- Một thiết bị không lặp hai lần trong cùng đợt kiểm kê.
- Ghi nhận kiểm kê đã có kết quả phải có minh chứng và ghi chú; kết quả khác thiếu phải có tình trạng và phòng thực tế.
- Các bảng lịch sử không dùng cascade delete để tránh mất lịch sử ngoài ý muốn.

## Nghiệp vụ phải thực hiện thêm tại backend

CHECK và khóa ngoại không thay thế xác thực, quyền API hoặc quy trình nghiệp vụ. Bộ SQL này không tự tạo middleware bảo mật, trigger khóa lịch sử hoặc stored procedure chốt kiểm kê.

Backend phải kiểm tra và thực hiện trong giao dịch khi cần:

1. Đúng quan hệ loại đơn vị cha/con và không tạo vòng lặp nhiều cấp trong cây. CHECK hiện chỉ ngăn đơn vị làm cha chính nó, không tự ngăn mọi chu trình.
2. Tài khoản, phiên, quyền, phạm vi đơn vị, người gửi báo hỏng và kỹ thuật viên được giao.
3. Khi xác nhận bàn giao: khóa/kiểm tra thiết bị hiện tại, so sánh nơi đi, cập nhật đơn vị/vị trí, phiếu và lịch sử trong cùng giao dịch. Không xác nhận lặp.
4. Không sửa/xóa phiếu đã xác nhận hoặc kết quả kiểm kê đã chốt; không xóa thiết bị có lịch sử hay đợt đã ghi nhận.
5. Khi chốt kiểm kê: danh sách phải đúng tập thiết bị hiện tại trong phòng và phạm vi; không thiếu, thừa hay trùng mã; trạng thái, đơn vị, phòng thực tế phải khớp; có minh chứng; giữ snapshot lịch sử. Chỉ CHECK trên Inventories chưa thể đối chiếu toàn bộ các bảng này.
6. Không khóa/xóa/thu hồi quản trị viên hoạt động cuối cùng; xử lý đồng thời trong giao dịch phù hợp.
7. Kiểm tra hoạt động của phòng/đơn vị, không cấp quyền hoặc bố trí mới vào đối tượng ngừng hoạt động.

Ứng dụng chỉ nên truy cập SQL Server bằng tài khoản dịch vụ có quyền cần thiết; không cho người dùng trình duyệt kết nối database trực tiếp.

## Ghi chú khi chuyển dữ liệu từ SQLite sang SQL Server

- Cần thư viện kết nối SQL Server, pool kết nối, câu lệnh tham số hóa và giao dịch phù hợp. Backend đã có adapter SQL Server; bộ SQL chỉ chịu trách nhiệm tạo bảng.
- Thay cú pháp SQLite như `?`, `INSERT OR IGNORE`, `INSERT OR REPLACE`, PRAGMA và cách tạo schema bằng truy vấn tương thích SQL Server.
- Loại bỏ mọi chỗ đọc/ghi `Users.initial_password`; schema mới chủ ý không lưu mật khẩu gốc.
- Ghi NULL cho scope toàn trường, chuỗi rỗng của khóa ngoại/ngày/trạng thái chưa ghi; chuyển định dạng thời gian và ngày báo hỏng sang kiểu date/datetime2.
- Bổ sung ID người xác nhận và các trường người thực hiện khi lưu dữ liệu; không dùng tên hiển thị làm bằng chứng quyền.
- Phiên bản cũ cho phép xóa một số bản ghi bằng cascade. Phiên bản SQL Server dùng NO ACTION; backend phải xóa các dòng phụ được phép theo đúng giao dịch hoặc dùng khóa/ngừng sử dụng.
- Không copy thẳng database SQLite hay chạy seed.cjs hiện tại vào SQL Server. Cần quy trình chuyển đổi có ánh xạ và kiểm tra dữ liệu riêng.

## Kiểm chứng

Các script đã qua kiểm tra cú pháp bằng `SET PARSEONLY ON` trên SQL Server 2022 tại `DESKTOP-RT1K5NV\SQLEXPRESS`. Không chạy tạo database, bảng hay nạp dữ liệu vào instance của bạn trong bước chuẩn bị tài liệu. Kiểm tra cú pháp không thay thế kiểm tra tạo bảng, khóa ngoại, giao dịch và dữ liệu thực sau khi bạn chạy bằng SSMS.

Tài liệu tham chiếu: [CREATE TABLE](https://learn.microsoft.com/en-us/sql/t-sql/statements/create-table-transact-sql), [CHECK constraints](https://learn.microsoft.com/en-us/sql/relational-databases/tables/create-check-constraints), [Recursive CTE](https://learn.microsoft.com/en-us/sql/t-sql/queries/recursive-common-table-expression-transact-sql).

## Công cụ seed SQL Server cũ

`backend/seed-sqlserver.cjs` là công cụ nạp dữ liệu minh họa của bản cũ, không phải công cụ nhập nguồn công khai cho PostgreSQL. Nếu chủ động dùng công cụ này trên DB thử riêng, phải đặt biến môi trường `UNIASSETS_LEGACY_SEED_PASSWORD` (ít nhất 12 ký tự). Script không chứa mật khẩu viết sẵn và không in mật khẩu ra log. Không chạy trên DB đang sử dụng hoặc dùng để khởi tạo lại tài khoản .NET.
