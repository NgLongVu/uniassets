> Cập nhật 31/10/2026: người dùng đã chọn SQL Server thay PostgreSQL. Hướng dẫn hiện hành: [SQL Server](SQL_Server_dotnet.md). Các mục PostgreSQL bên dưới mô tả giai đoạn trước; không dùng để cấu hình bản hiện tại.

# Chạy bản UniAssets .NET / Angular

## Phạm vi hiện có

Đã có solution bốn lớp, migration PostgreSQL, đăng nhập OIDC Code + PKCE, JWT Bearer, refresh rotation, kiểm tra phiên/token trên DB, logout và phân quyền theo đơn vị. Angular có tổng quan và các trang quản trị tài khoản, cơ cấu/phòng, tài sản, bàn giao, sửa chữa, kiểm kê có ảnh và báo cáo Excel. Các trang gọi API thật và lưu PostgreSQL.

Chưa import dữ liệu SQL Server cũ. Redis đã cache báo cáo tổng hợp và hồ sơ công khai, có fallback PostgreSQL và generation trong transaction; xem [Redis](Redis.md). Không cache xác thực hoặc quyền. Bản Node.js/SQL Server cũ vẫn nằm tại `backend`/`frontend` và chưa bị thay đổi luồng chạy. Phạm vi và giới hạn chi tiết: [Tiến độ .NET](Tien_do_dotnet.md).

## Yêu cầu và công cụ

- SDK .NET 10.0.403 (global.json); Node 24.22.2 hoặc phiên bản đáp ứng Angular 22; npm; PowerShell 7.
- PostgreSQL 18 với database phát triển riêng. Các kiểm thử tích hợp cần quyền tạo/xóa **database test** trên server test/local.
- Microsoft Edge để chạy browser smoke. Các cổng 5180 và 4200 phải trống khi chạy integration tests.
- Redis 8.2.10 portable cho local Windows hoặc Redis server riêng. Fixture tích hợp chạy Redis riêng; xem `tools/start-redis.ps1` và [hướng dẫn Redis](Redis.md). Docker là lựa chọn thay thế, chưa chạy thử trên máy này.

Trên máy này, SDK .NET/Node và PostgreSQL portable đã được giải nén trong `.tools`; không commit công cụ, certificate hoặc dữ liệu `.local`.

```powershell
# Từ thư mục gốc dự án; chỉ thay môi trường của terminal hiện tại
. ./tools/use-dev-tools.ps1
dotnet --version
node --version
dotnet restore UniAssets.sln --locked-mode
dotnet tool restore
npm.cmd --prefix web ci
dotnet build UniAssets.sln --no-restore -m:1 -nr:false -p:UseSharedCompilation=false
```

`UseSharedCompilation=false` giúp tránh compiler server/named-pipe bị chặn trong môi trường sandbox Windows.

## PostgreSQL portable trên máy này

```powershell
./tools/start-postgres.ps1
./tools/start-redis.ps1
./tools/manage-db.ps1 -Action migrate
./tools/manage-db.ps1 -Action init-admin -Email "email-cua-ban@truong.edu.vn" -Name "Quản trị viên"
```

Lệnh init-admin hỏi mật khẩu qua secure prompt; cần ít nhất 12 ký tự, chữ hoa/thường, số và ký hiệu. Chỉ chạy khi DB chưa có tài khoản; không reset tài khoản đã tồn tại. Không có tài khoản/mật khẩu mẫu trong source. Mật khẩu kết nối PostgreSQL local được sinh ngẫu nhiên, lưu tại `.local/development.json` đã ignore; không gửi file này lên Git.

PostgreSQL portable chỉ nghe `127.0.0.1:55432`, không tạo Windows service. Dừng bằng `./tools/stop-postgres.ps1`. Không dùng `stop-postgres.ps1` để dừng SQL Server hoặc PostgreSQL khác.

## Nếu dùng Docker hoặc PostgreSQL đã có

```powershell
# Đặt mật khẩu riêng vào deploy/.env từ deploy/.env.example trước khi chạy
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d
# Đặt ConnectionStrings__Main qua cấu hình bí mật của terminal/IDE
# Ví dụ cấu trúc: Host=127.0.0.1;Port=55432;Database=uniassets_dev;Username=uniassets_dev;Password=...
$env:ASPNETCORE_ENVIRONMENT = 'Development'
./tools/manage-db.ps1 -Action migrate
```

Không chạy PostgreSQL Docker và portable cùng cổng. Compose hiện phục vụ phát triển trên loopback; Redis không có xác thực nên không dùng cấu hình này để mở dịch vụ ra Internet. Máy hiện chưa có Docker, do đó Compose chưa được kiểm chứng bằng một lần khởi chạy Docker thực tế.

## Chạy backend và frontend

Terminal 1:

```powershell
./tools/run-api.ps1
```

Terminal 2:

```powershell
. ./tools/use-dev-tools.ps1
npm.cmd --prefix web start
```

Mở **http://127.0.0.1:4200**. Giữ đúng `127.0.0.1`, không đổi thành `localhost` tùy ý vì redirect URI OIDC đăng ký chính xác. Nhấn Đăng nhập để đi qua trang Identity tại cổng 5180.

Các endpoint xác thực và nền:

| Endpoint | Xác thực |
|---|---|
| `GET /health/live` | Công khai, kiểm tra tiến trình |
| `GET /health/ready` | Công khai, kiểm tra kết nối PostgreSQL và migration còn thiếu |
| `GET /openapi/v1.json` | Chỉ Development |
| `GET /.well-known/openid-configuration` | Metadata OIDC công khai |
| `GET /connect/authorize`, `POST /connect/token` | OIDC chuẩn; public client yêu cầu PKCE |
| `GET/POST /account/login` | Cookie đăng nhập máy chủ Identity, POST có antiforgery và rate limit |
| `GET /api/v1/auth/me` | JWT hợp lệ + phiên/tài khoản/token entry còn hiệu lực |
| `POST /api/v1/auth/logout` | JWT; thu hồi phiên và xóa cookie tại origin nhận phản hồi |
| `GET /api/v1/units` | JWT + `units.read`; lọc đơn vị theo quyền |

API nghiệp vụ: `/api/v1/users`, `/roles`, `/units`, `/rooms`, `/assets`, `/transfers`, `/tickets`, `/inventories`, `/inventory-items`, `/attachments`, `/reports`. Tài khoản tách thao tác profile/active/password/grants; phiếu có command confirm/cancel/correction, assign/progress và record/sync/finalize. OpenAPI development liệt kê DTO, method và route đầy đủ.

API nghiệp vụ chỉ chấp nhận Bearer; cookie Identity không thay thế JWT. Cookie được dùng ở máy chủ đăng nhập OIDC. Trong development loopback mới cho phép HTTP; production bắt buộc HTTPS và certificate ký/mã hóa do môi trường triển khai cấp. Private key phát triển được tạo tại `src/UniAssets.Api/.local`, đã ignore.

Angular giữ token trong bộ nhớ. `sessionStorage` chỉ giữ state/nonce/PKCE verifier ngắn hạn để hoàn tất redirect, rồi được tiêu thụ; không chứa access/refresh/id token. Khi reload, người dùng có thể thực hiện lại Code + PKCE qua phiên Identity còn hiệu lực. Refresh thực hiện trước request API khi token gần hết hạn; không tự phát lại mutation sau 401.

## Kiểm thử

```powershell
# PostgreSQL phải đang chạy; dừng app đang dùng 5180/4200 trước
. ./tools/use-dev-tools.ps1
./tools/test-dotnet.ps1

# Chỉ chạy browser smoke, vẫn có API và DB test thật
./tools/test-dotnet.ps1 -BrowserOnly
```

Fixture tạo database tên `uniassets_test_<guid>`, áp dụng migration và tạo tài khoản/dữ liệu kiểm thử riêng, rồi xóa đúng database đó khi kết thúc. Bộ test không tạo dữ liệu trong `uniassets_dev` và không sửa SQL Server cũ. Có thể đặt `UNIassets_TEST_POSTGRES` bằng connection string tới **server test/local riêng** có quyền CREATEDB; fixture chỉ tạo/xóa database mang prefix kiểm thử.

Kiểm tra bao gồm: tách scope của nhiều vai trò, self/subtree, grant lỗi, PKCE, code replay, JWT sai chữ ký/issuer/audience/hạn, refresh rotation/reuse, thu hồi sau logout/khóa/đổi security stamp, thay đổi quyền ở request tiếp theo, CSRF login và Edge desktop/mobile với API thật. Ảnh kiểm chứng nằm tại `.local/verification`.

Test fixture đặt ngưỡng rate limit login cao hơn trong tiến trình test để các ca độc lập không chặn nhau; cấu hình ứng dụng mặc định vẫn 10 lần/phút theo IP và khóa tài khoản sau 5 lần sai.

## Sao lưu và xác minh khôi phục

```powershell
./tools/backup-postgres.ps1
./tools/verify-postgres-backup.ps1 -BackupFile '.local/backups/ten-file.dump'
```

Backup phát triển lưu trong `.local/backups`, không đưa lên Git. Lệnh verify tạo DB `uniassets_restore_<guid>` mới, khôi phục và đọc thử rồi dọn DB đó; không ghi đè `uniassets_dev`. Ảnh minh chứng bản mới lưu dạng bytea trong PostgreSQL nên nằm trong cùng bản dump. Đây là diễn tập local; lịch backup, mã hóa và lưu bản sao ngoài máy production chưa triển khai.

## Những điểm chưa hoàn thành

- Chưa import dữ liệu SQL Server cũ; không dùng lại mật khẩu thuần và chưa có verifier scrypt chuyển tiếp.
- Redis thật đã được kiểm chứng cache, timeout/fallback và phục hồi. Chưa kiểm chứng Docker, tải production hay nhiều API instance.
- Chưa triển khai production, proxy HTTPS, backup/restore, certificate rotation hay xác minh cấu hình Docker thực tế.
- Git local đã được khởi tạo trên nhánh `main` theo yêu cầu ngày 30/10/2026. Chưa cấu hình remote hoặc push; không đưa cấu hình local, khóa riêng, DB hay backup vào commit.

## Giao diện quản trị mới

Chi tiết bố cục, các luồng panel và kiểm thử hồi quy: [Thiết kế UI](Thiet_ke_UI.md). Giao diện tại `http://127.0.0.1:4200/`; nếu reload làm mất token trong bộ nhớ, đăng nhập lại qua phiên OIDC.
