# UniAssets — Quản lý tài sản trường đại học

Bản đang dùng: **.NET 10 / Angular 22 / SQL Server / Redis**, REST API và JWT/OIDC Code + PKCE.

## Chạy trên máy hiện tại

```powershell
. ./tools/use-dev-tools.ps1
dotnet restore UniAssets.sln --locked-mode
npm.cmd --prefix web ci
npm.cmd start
```

Mở http://127.0.0.1:4200/. Lệnh start khởi động LocalDB, Redis, cập nhật schema và chạy API/web; không seed hay reset tài khoản. Ctrl+C dừng API/web của phiên. Cần .NET, Node, PowerShell 7 và SQL Server LocalDB đã có trên máy; công cụ portable nằm trong `.tools` nếu có.

- [Hướng dẫn phát triển và kiểm thử](docs/Phat_trien_dotnet.md)
- [Kết nối SQL Server bằng SSMS, sao lưu/phục hồi](docs/SQL_Server_dotnet.md)
- [Nguồn hồ sơ công khai](docs/Nguon_du_lieu_cong_khai.md)
- [Redis](docs/Redis.md)
- [Tiến độ và giới hạn](docs/Tien_do_dotnet.md)

## Kiểm thử

`npm test` chạy build Angular, frontend tests và .NET/integration/browser tests trên DB SQL Server và Redis test riêng. Dừng phiên npm start trước vì test cần cổng 5180/4200. Không dùng DB UniAssets để seed/test.

## Cấu trúc

`src/` backend .NET, `web/` Angular, `tests/` kiểm thử, `tools/` công cụ hiện hành, `deploy/` Compose tùy chọn. Bản Node.js cũ đã được gỡ khỏi cây mã nguồn; có thể tra cứu trong lịch sử Git. Đã gỡ PostgreSQL local; backup nguồn chuyển đổi vẫn được giữ riêng trong `.local/backups`. Đã gỡ công cụ chuyển đổi một lần và thư viện PostgreSQL; code chỉ hỗ trợ SQL Server.

Không commit `.local`, `.tools`, dữ liệu, certificate, mật khẩu hoặc token.

Bộ dữ liệu kiểm thử web đầy đủ chỉ nạp chủ động theo [hướng dẫn dữ liệu kiểm thử](docs/Du_lieu_kiem_thu_web.md), không tự chạy khi khởi động ứng dụng.
