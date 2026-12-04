# UniAssets — Quản lý tài sản trường đại học

Bản đang dùng: **.NET 10 / Angular 22 / SQL Server / Redis**, REST API và JWT/OIDC Code + PKCE.

## Chạy trên máy hiện tại

Nhấp đúp **`Mo-UniAssets.cmd`** ở thư mục gốc, hoặc mở terminal tại thư mục này và chạy **`npm start`**. Lệnh sẽ kiểm tra SQL Server đã cấu hình, bật Redis/API/Angular và tự mở trình duyệt khi giao diện sẵn sàng. Giữ cửa sổ chạy ứng dụng; nhấn Ctrl+C để dừng API/web do phiên đó khởi động. Nếu ứng dụng đang chạy, lệnh mở lại giao diện hiện có.

Bộ khởi động tự tìm PowerShell 7 trong PATH, bản portable `.tools/powershell/pwsh.exe`, vị trí cài đặt chuẩn hoặc runtime có sẵn của Codex trên máy. Terminal không cần nhận diện được lệnh `pwsh`. Nếu máy chưa có PowerShell 7 ở các vị trí này, thông báo sẽ hướng dẫn cài hoặc bổ sung bản portable.

Trong lúc khởi động, chạy lệnh thêm lần nữa sẽ thông báo chờ phiên hiện có. Kiểm tra Redis có timeout; nếu cache không khởi động được, phiên local thông báo rõ và tiếp tục truy vấn SQL Server trực tiếp. Cấu hình cache đã lưu không bị sửa.

Chuẩn bị thư viện lần đầu khi chưa có:

```powershell
. ./tools/use-dev-tools.ps1
dotnet restore UniAssets.sln --locked-mode
npm.cmd --prefix web ci
npm.cmd start
```

Địa chỉ giao diện: http://127.0.0.1:4200/. SQL Server lấy từ `.local/sqlserver-development.json` (máy hiện tại dùng SQL Express); chỉ mặc định LocalDB khi chưa có cấu hình. Lệnh start cập nhật schema, không seed hay reset tài khoản. Cần .NET, Node, PowerShell 7 và SQL Server; công cụ portable được chọn từ `.tools` nếu có. Lỗi khởi động được in trong terminal, log API/Angular nằm trong `.local`. Có thể dùng `npm start -- -NoBrowser` khi không muốn tự mở trình duyệt.

- [Hướng dẫn phát triển và kiểm thử](docs/Phat_trien_dotnet.md)
- [Kết nối SQL Server bằng SSMS, sao lưu/phục hồi](docs/SQL_Server_dotnet.md)
- [Nguồn hồ sơ công khai](docs/Nguon_du_lieu_cong_khai.md)
- [Redis](docs/Redis.md)
- [Tiến độ và giới hạn](docs/Tien_do_dotnet.md)
- [Phân công nhóm và quy trình nhánh/PR](docs/Phan_cong.md)
- [Hướng dẫn chi tiết cho thành viên mới](docs/Huong_dan_thanh_vien.md)

## Kiểm thử

`npm test` chạy build Angular, frontend tests và .NET/integration/browser tests trên DB SQL Server và Redis test riêng. Dừng phiên npm start trước vì test cần cổng 5180/4200. Không dùng DB UniAssets để seed/test.

## Cấu trúc

`src/` backend .NET, `web/` Angular, `tests/` kiểm thử, `tools/` công cụ hiện hành, `deploy/` Compose tùy chọn. Bản Node.js cũ đã được gỡ khỏi cây mã nguồn; có thể tra cứu trong lịch sử Git. Đã gỡ PostgreSQL local; backup nguồn chuyển đổi vẫn được giữ riêng trong `.local/backups`. Đã gỡ công cụ chuyển đổi một lần và thư viện PostgreSQL; code chỉ hỗ trợ SQL Server.

Không commit `.local`, `.tools`, dữ liệu, certificate, mật khẩu hoặc token.

Bộ dữ liệu kiểm thử web đầy đủ chỉ nạp chủ động theo [hướng dẫn dữ liệu kiểm thử](docs/Du_lieu_kiem_thu_web.md), không tự chạy khi khởi động ứng dụng.
