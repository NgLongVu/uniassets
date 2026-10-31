# UniAssets — Quản lý cơ sở vật chất & Thiết bị trường đại học

**Bản .NET 10 + Angular 22 + SQL Server + Redis** có đăng nhập JWT/OIDC, quản trị tài khoản/quyền, đơn vị/phòng, tài sản, bàn giao, sửa chữa, kiểm kê có ảnh và báo cáo Excel tại `src/` và `web/`. Xem [hướng dẫn chạy và kiểm thử bản mới](docs/Phat_trien_dotnet.md) và [trạng thái triển khai](docs/Tien_do_dotnet.md). Đã tích hợp cache Redis cho báo cáo và hồ sơ công khai; xem [vận hành Redis](docs/Redis.md). Chưa import DB SQL Server cũ hoặc triển khai production.

Bản .NET hiện dùng SQL Server LocalDB, xem [kết nối SSMS và chạy ứng dụng](docs/SQL_Server_dotnet.md). PostgreSQL cũ được giữ làm nguồn phục hồi.

Phần hướng dẫn Node.js/SQL Server bên dưới mô tả **bản cũ** tại `backend/` và `frontend/`.

Hệ thống quản lý cơ sở vật chất và thiết bị của trường đại học, hoạt động thực tế với Backend Node.js, Cơ sở dữ liệu SQL Server trên máy cục bộ, Xác thực phân quyền RBAC và Scoping theo cây đơn vị.

Xuất báo cáo mặc định bằng Excel `.xlsx` thật, có định dạng và giữ Unicode; CSV UTF-8 BOM là lựa chọn phụ. Xem [hướng dẫn xuất báo cáo Excel](docs/Xuat_bao_cao_Excel.md) về bộ lọc, phân quyền, định dạng và kiểm thử.

---

## 1. Khởi chạy hệ thống

### Khởi động máy chủ:
```powershell
npm install
npm run db:migrate
npm start
```
Sau đó truy cập trình duyệt tại: **http://localhost:4173**

Chức năng ảnh minh chứng kiểm kê cần migration bổ sung `InventoryAttachments` và `InventoryItems.is_active`; migration chạy lại được, không xóa dữ liệu cũ. Dừng backend cũ trước khi chạy và tải lại trình duyệt bằng `Ctrl+F5`. Xem [hướng dẫn ảnh minh chứng kiểm kê](docs/Anh_minh_chung_kiem_ke.md) để biết cách sử dụng, lưu trữ, phân quyền và kiểm thử.

Cấu hình hiện tại dùng Windows Authentication tới `DESKTOP-RT1K5NV\SQLEXPRESS`, database `UniAssets`. Chạy `npm run db:check` để kiểm tra. Nếu chưa có tài khoản, mở website để tự tạo quản trị viên đầu tiên. Hướng dẫn chi tiết: [Kết nối SQL Server](docs/Ket_noi_SQL_Server.md).

### Chạy kiểm thử tích hợp SQL Server và trình duyệt:
```powershell
npm test
```

Bộ kiểm thử dùng SQL Server thật, tạo bản ghi kiểm chứng riêng và tự dọn sau khi chạy. Kiểm thử trình duyệt dùng Microsoft Edge và Playwright Core (có thể cấu hình `EDGE_PATH` và `PLAYWRIGHT_CORE_PATH`). Bao gồm cập nhật trực tiếp SQL rồi tải lại giao diện, thống kê/CSV có bộ lọc, dữ liệu rỗng, lỗi kết nối thực tế và Thử lại. Không dừng dịch vụ SQL Server; trường hợp lỗi dùng một tiến trình riêng với địa chỉ SQL không truy cập được.

### Khởi tạo hoặc cập nhật tài khoản Quản trị viên (CLI):
```powershell
node init-admin.cjs <email> <mật_khẩu> [họ_tên]
# Ví dụ:
node init-admin.cjs <email> <mat_khau_do_ban_dat> "Quản trị hệ thống"
```

### Kiểm tra danh mục khởi tạo:
```powershell
npm run seed
```

---

## 2. Tài khoản và dữ liệu

Database SQL Server không tự tạo tài khoản hoặc mật khẩu mẫu. Khi chưa có tài khoản, website hiển thị biểu mẫu tạo quản trị viên đầu tiên với mật khẩu do bạn đặt. Sau khi đăng nhập, tạo các tài khoản khác và chọn vai trò, đơn vị phụ trách trong mục Tài khoản.

Ứng dụng bắt buộc dùng SQL Server. `DB_PROVIDER` mặc định là `sqlserver`; mọi giá trị khác bị từ chối khi khởi động. Không tự nạp dữ liệu nghiệp vụ mẫu, không chuyển sang SQLite và không dùng localStorage làm nguồn dữ liệu. `npm run seed` chỉ kiểm tra cấu trúc SQL và danh mục vai trò đã cài đặt.

Giao diện hiển thị “Đang tải dữ liệu” trong lúc chờ API. Nếu API lỗi, mất kết nối hoặc trả về dữ liệu không hợp lệ, dữ liệu cũ và các nút xuất báo cáo được ẩn; thông báo “Không thể tải dữ liệu từ cơ sở dữ liệu” có nút “Thử lại”. Truy vấn thành công nhưng không có bản ghi hiển thị “Chưa có dữ liệu”. Thống kê dùng API `/api/reports/summary`, CSV được truy vấn mới từ SQL Server theo cùng bộ lọc và quyền xuất báo cáo.

Mỗi lần chuyển trang hoặc đổi trang danh sách, frontend truy vấn lại backend. Khi trang đang mở, kiểm tra kết nối mỗi giây với thời hạn 3,5 giây; khi phát hiện lỗi, xóa dữ liệu nghiệp vụ đang giữ trong bộ nhớ và hiển thị lỗi. Quay lại cửa sổ cũng kích hoạt kiểm tra kết nối.

Theo yêu cầu của dự án, `.env` bật `REQUIRE_SSMS_CONNECTION=true`: website chỉ cho tải dữ liệu khi **Object Explorer của SSMS đang Connect** tới server cấu hình, cùng tài khoản Windows trên máy chạy backend. Bấm **Disconnect** trong SSMS hoặc đóng SSMS sẽ khiến backend đóng pool, trả HTTP 503 `SSMS_DISCONNECTED`, chặn đọc/ghi và xuất báo cáo. Connect lại trong SSMS rồi bấm **Thử lại** trên website để tải dữ liệu mới.

Backend dùng PowerShell 7 (`SSMS_MONITOR_POWERSHELL=pwsh.exe`) và Windows UI Automation để đọc Object Explorer, đồng thời đối chiếu phiên SQL thật. Cần chạy Node và SSMS trong cùng phiên desktop Windows và cùng mức quyền; nếu không đọc được trạng thái SSMS thì giữ dữ liệu bị khóa. Kiểm tra UI là cần thiết vì driver có thể giữ phiên SQL trong pool sau khi SSMS Disconnect. Đây là chế độ phụ thuộc SSMS dành cho môi trường local; nó không thay thế Windows Authentication hoặc phân quyền API.

`npm test` kiểm tra chính sách theo trạng thái SSMS hiện tại mà không tự Connect/Disconnect cửa sổ của người dùng. Kiểm thử vòng đời UI thật chạy riêng bằng `node backend/tests/ssms-connection.integration.cjs --disconnect-test` sau khi Connect Object Explorer trong SSMS; lệnh này đọc dữ liệu thật, bấm Disconnect và kiểm tra website/API bị khóa. Sau kiểm thử, kết nối lại SSMS rồi bấm Thử lại để sử dụng tiếp. Tài khoản kiểm thử tạm được dọn sau khi chạy; không sửa bản ghi nghiệp vụ.

## 3. Kiến trúc & Công nghệ

- **Backend**: Node.js HTTP Server, kiến trúc dịch vụ phân tầng (`src/api.cjs`, `src/middleware.cjs`, `src/permissions.cjs`, `src/services/`).
- **Cơ sở dữ liệu**: Chỉ SQL Server qua `mssql/msnodesqlv8`, Windows Authentication, truy vấn tham số hóa và giao dịch riêng theo yêu cầu. Cấu hình kết nối chỉ nằm trong biến môi trường backend. Backend kiểm tra kết nối khi khởi động và trước mỗi API; lỗi truy vấn trả HTTP 503 với mã `DB_UNAVAILABLE`.
- **Xác thực**:
  - Mật khẩu được băm bằng thuật toán mật mã `scrypt` (`crypto.scryptSync`) với muối ngẫu nhiên (salt).
  - Quản lý phiên bằng Session token bảo mật (SHA-256 token hash) lưu trong bảng `Sessions`, hỗ trợ HttpOnly Cookie và Authorization Bearer Header.
  - Tích hợp giới hạn tần suất đăng nhập (Brute-force protection) và thông báo an toàn không làm lộ tài khoản.
- **Phân quyền (RBAC) & Phạm vi (Data Scoping)**:
  - Phân quyền theo cặp `Tài nguyên.Hành động` (42 quyền chi tiết).
  - Phạm vi đơn vị được gắn chặt chẽ theo từng lần cấp vai trò (`all`, `self`, `subtree`).
  - Hệ thống kiểm tra độc lập tại Backend, ngăn chặn tuyệt đối can thiệp client-side hoặc sửa `localStorage`.
- **Frontend**: Vanilla HTML5, CSS3, JavaScript. Giao diện tải dữ liệu và trạng thái quyền từ API `/api/auth/me`. Nút thao tác và trang được hiển thị chặt chẽ theo quyền thực tế của người dùng.

---

## 4. Danh sách API chính

- **Xác thực**:
  - `POST /api/auth/login`: Đăng nhập, trả về session cookie & token.
  - `POST /api/auth/logout`: Thu hồi phiên và xóa cookie.
  - `GET /api/auth/me`: Lấy thông tin tài khoản, vai trò và danh mục quyền của phiên hiện tại.
- **Tài sản (`assets.*`)**:
  - `GET /api/assets`: Danh sách thiết bị (lọc theo quyền trước, sau đó áp dụng bộ lọc).
  - `GET /api/assets/:id`: Chi tiết hồ sơ và lịch sử thiết bị.
  - `POST /api/assets`: Thêm thiết bị mới vào cơ sở dữ liệu.
  - `PUT /api/assets/:id`: Sửa thông tin hồ sơ thiết bị.
  - `PATCH /api/assets/:id/status`: Cập nhật trạng thái kèm lưu lý do nghiệp vụ.
  - `DELETE /api/assets/:id`: Xóa thiết bị (chặn xóa nếu đã có phòng, lịch sử, phiếu bàn giao, sửa chữa, kiểm kê).
- **Phòng & Địa điểm (`rooms.*`)**:
  - `GET /api/rooms`, `POST /api/rooms`, `PUT /api/rooms/:id`, `DELETE /api/rooms/:id`.
- **Đơn vị tổ chức (`units.*`)**:
  - `GET /api/units`, `POST /api/units`, `PUT /api/units/:id`, `DELETE /api/units/:id`.
- **Bàn giao & Điều chuyển (`transfers.*`)**:
  - `GET /api/transfers`, `POST /api/transfers`, `PUT /api/transfers/:id`, `DELETE /api/transfers/:id`.
  - `POST /api/transfers/:id/confirm`: Xác nhận bàn giao (cập nhật phòng và đơn vị quản lý tài sản trong giao dịch DB).
  - `POST /api/transfers/:id/cancel`: Hủy phiếu chờ xác nhận.
- **Báo hỏng & Sửa chữa (`tickets.*`, `repairs.*`)**:
  - `GET /api/tickets`, `POST /api/tickets`, `PUT /api/tickets/:id`, `DELETE /api/tickets/:id`.
  - `PATCH /api/tickets/:id/process`: Phân công kỹ thuật viên, cập nhật tiến độ, xác nhận hoàn tất.
- **Kiểm kê (`inventories.*`)**:
  - `GET /api/inventories`, `POST /api/inventories`, `PUT /api/inventories/:id`, `DELETE /api/inventories/:id`.
  - `PATCH /api/inventories/:id/record`: Ghi nhận kết quả thực tế từng mã thiết bị và chốt kiểm kê (chặn chốt nếu còn chênh lệch).
  - `POST /api/inventories/:id/sync`: Đối chiếu lại danh sách thiết bị hiện tại của phòng.
- **Thống kê & Báo cáo (`reports.*`)**:
  - `GET /api/reports/summary`: Tổng hợp chỉ số tài sản, chi phí theo phạm vi.
  - `GET /api/reports/export-assets`: Xuất file CSV danh mục tài sản (UTF-8 có BOM mở Excel tiếng Việt).
  - `GET /api/reports/export-tickets`: Xuất file CSV lịch sử sửa chữa.
- **Quản trị người dùng (`users.*`)**:
  - `GET /api/users`, `POST /api/users`, `PUT /api/users/:id`, `DELETE /api/users/:id`.
  - Ngăn chặn xóa hoặc khóa quản trị viên hoạt động cuối cùng của hệ thống.
