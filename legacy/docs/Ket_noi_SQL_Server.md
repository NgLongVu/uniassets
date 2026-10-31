# Kết nối UniAssets với SQL Server trên máy của bạn

Backend đã hỗ trợ SQL Server qua `mssql/msnodesqlv8`, sử dụng Windows Authentication. Giao diện gọi API Node.js; Node.js kết nối SQL Server, không đưa thông tin kết nối lên trình duyệt.

## Cấu hình đang dùng

```dotenv
DB_PROVIDER=sqlserver
SQLSERVER_SERVER=DESKTOP-RT1K5NV\SQLEXPRESS
SQLSERVER_DATABASE=UniAssets
SQLSERVER_DRIVER=ODBC Driver 17 for SQL Server
SQLSERVER_TRUST_CERTIFICATE=true
PORT=4173
```

Các giá trị này nằm trong `.env` tại thư mục gốc dự án. Không cần tên đăng nhập hoặc mật khẩu SQL. Tiến trình Node.js dùng tài khoản Windows đang chạy nó, đã kiểm tra kết nối bằng `DESKTOP-RT1K5NV\ADMIN`.

`TrustServerCertificate=true` tương ứng lựa chọn Trust server certificate trong ảnh SSMS của bạn, dùng cho SQL Server cục bộ. Khi triển khai lên máy chủ khác có chứng chỉ đáng tin cậy, cấu hình `false` và cấp quyền cho đúng tài khoản Windows chạy dịch vụ.

## Mở website và tạo tài khoản đầu tiên

Dự án hiện bật `REQUIRE_SSMS_CONNECTION=true`. Trước khi tải dữ liệu, Connect Object Explorer trong SSMS tới đúng instance bằng cùng tài khoản Windows. Khi bạn Disconnect trong SSMS hoặc đóng SSMS, backend đóng pool và trả lỗi 503 `SSMS_DISCONNECTED`; giao diện xóa dữ liệu đang hiển thị. Connect lại rồi bấm Thử lại để tải dữ liệu mới.

Chế độ này dùng PowerShell 7 và Windows UI Automation để đọc Object Explorer, kết hợp kiểm tra phiên SQL thật. Node và SSMS cần chạy trong cùng phiên desktop Windows, cùng mức quyền. Cấu hình đường dẫn PowerShell 7 bằng `SSMS_MONITOR_POWERSHELL` trong `.env` nếu `pwsh.exe` chưa nằm trong PATH. Không đọc được giao diện SSMS thì giữ dữ liệu bị khóa.

1. Vào thư mục dự án, mở terminal bằng tài khoản Windows được cấp quyền SQL Server.
2. Chạy `npm install` nếu vừa sao chép dự án sang máy khác.
3. Chạy `npm run db:check`. Kết quả thành công hiển thị database `UniAssets`, tài khoản Windows và số lượng tài khoản/thiết bị.
4. Chạy `npm start`.
5. Mở `http://localhost:4173/`.
6. Nếu database chưa có tài khoản, website hiển thị **Tạo quản trị viên đầu tiên**. Nhập họ tên, email, mật khẩu ít nhất 12 ký tự, rồi chọn **Tạo tài khoản và đăng nhập**.
7. Tạo đơn vị, phòng, thiết bị và tài khoản từ các phần quản lý. Có thể xem dữ liệu mới trong SSMS bằng Refresh hoặc SELECT lại bảng.

Chức năng khởi tạo tài khoản đầu tiên tự khóa khi đã có tài khoản trong database. Không có mật khẩu quản trị mặc định, không hiển thị mật khẩu người dùng trong danh sách tài khoản.

Database của bạn đã có 16 bảng và dữ liệu danh mục nên backend không chạy lại file tạo bảng, không tự nhập tài sản/tài khoản mẫu. Dữ liệu SQLite cũ trong `data/uniassets.db` được giữ riêng, chưa tự chuyển vào SQL Server.

## Kiểm tra dữ liệu bằng SSMS

```sql
USE UniAssets;

-- Không chọn password_hash trong truy vấn danh sách thông thường.
SELECT id, full_name, email, status FROM dbo.Users;
SELECT id, name, unit_id, room_id, status, price FROM dbo.Assets;
SELECT id, name, unit_id FROM dbo.Rooms;
```

Ví dụ: thêm thiết bị bằng website rồi SELECT lại `dbo.Assets` phải thấy bản ghi mới. Nếu đổi dữ liệu trực tiếp trong SSMS, tải lại trang để giao diện lấy dữ liệu mới.

## Khi kết nối bị lỗi

- **Không tìm thấy server:** kiểm tra dịch vụ `SQL Server (SQLEXPRESS)` đang chạy, tên instance đúng và kết nối cùng tên đó trong SSMS. Kiểm tra giao thức Shared Memory/TCP/IP theo cách triển khai, không mặc định cổng luôn là 1433 vì named instance có thể dùng cổng khác.
- **Login failed / permission denied:** Windows chạy Node phải có quyền trên `UniAssets`; đăng nhập SSMS thành công bằng một tài khoản khác không cấp quyền cho tiến trình Node hiện tại.
- **Không tìm thấy ODBC Driver 17:** cài driver phù hợp hoặc đổi `SQLSERVER_DRIVER` thành tên driver đã cài trên máy. Không thay driver name tùy ý.
- **Database thiếu bảng:** chạy lần lượt bộ SQL trong `database/sqlserver`; `01_schema.sql` chỉ dùng cho database chưa có bộ bảng, không ghi đè bảng hiện hữu.
- **Cổng 4173 đang được dùng:** dừng đúng tiến trình UniAssets cũ bằng Ctrl+C rồi chạy lại. Có thể đặt `PORT` khác trong `.env` nếu muốn chạy thêm một bản.
- Khi sửa `.env` hoặc mã backend, cần khởi động lại `npm start`.

## Kiểm thử

- `npm test`: chạy kiểm thử tích hợp API và trình duyệt trên SQL Server thật. Bản ghi kiểm thử có mã riêng `IT_<ngẫu nhiên>` hoặc `VERIFY_<ngẫu nhiên>` và được dọn sau khi chạy. Không thay đổi bản ghi nghiệp vụ hiện hữu.
- Kiểm thử trình duyệt cập nhật trực tiếp một bản ghi SQL, tải lại và đối chiếu giao diện; kiểm tra thống kê/CSV theo bộ lọc, dữ liệu rỗng, trạng thái tải, lỗi và Thử lại.
- Lỗi kết nối được kiểm tra bằng tiến trình riêng trỏ tới địa chỉ SQL không truy cập được, không dừng SQL Server đang phục vụ người dùng. Backend trả HTTP 503, không trả CSV; khi khởi động mà không kết nối được thì dừng, không chuyển sang SQLite.
- Đã kiểm thử đăng nhập, phân quyền, tạo quản trị viên đầu tiên, thêm/sửa/xóa, bàn giao, phân công và xử lý sửa chữa, chặn kiểm kê chênh lệch, chốt kiểm kê khớp, báo cáo, yêu cầu đồng thời và đăng xuất.

Tài liệu driver: https://tediousjs.github.io/node-mssql/ và https://github.com/TimelordUK/node-sqlserver-v8.
