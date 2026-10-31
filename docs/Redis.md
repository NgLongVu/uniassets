> Cập nhật 31/10/2026: chuyển nguồn chuẩn sang SQL Server theo yêu cầu; xem [SQL Server](SQL_Server_dotnet.md).

# Redis trong UniAssets

Đã tích hợp ngày 30/10/2026. Redis là cache đọc tùy chọn; SQL Server tiếp tục giữ dữ liệu nghiệp vụ, JWT/session, quyền và audit chuẩn.

## Phạm vi cache

- Báo cáo tổng hợp `GET /api/v1/reports/summary`: TTL 30 giây.
- Danh sách hồ sơ công khai `GET /api/v1/published-assets`: TTL 2 phút, giữ lọc/phân trang tại server.
- TTL cộng jitter ngẫu nhiên 0–999 ms. Payload tối đa 1 MiB; payload lớn được trả trực tiếp, không cache.
- Không cache mật khẩu, token, hồ sơ người dùng, kết quả kiểm tra quyền, lệnh ghi, Excel hoặc ảnh. Lookup tài sản/phòng vẫn đọc SQL Server vì truy vấn đã nhanh và chưa có số đo chứng minh cần cache.

## Chạy local Windows

```powershell
./tools/start-sqlserver.ps1
./tools/start-redis.ps1
./tools/manage-db.ps1 -Action migrate
./tools/run-api.ps1

# Terminal khác
. ./tools/use-dev-tools.ps1
npm --prefix web start
```

`start-redis.ps1` tải bản portable **Redis 8.2.10** từ [redis-windows/redis-windows](https://github.com/redis-windows/redis-windows/releases/tag/8.2.10), kiểm SHA-256 cố định rồi giải nén trong `.tools`. Đây là bản Windows do cộng đồng biên dịch từ mã Redis, dùng cho phát triển local; không phải bản Windows do Redis phát hành trực tiếp. [Tài liệu Redis](https://redis.io/docs/latest/operate/oss_and_stack/install/archive/install-redis/install-redis-on-windows/) mô tả các phương án Windows được hỗ trợ. Chưa kiểm chứng triển khai production hoặc Compose trên máy này.

- Chỉ bind `127.0.0.1:56379`, bật protected mode, mật khẩu ngẫu nhiên lưu trong `.local/redis-development.json`.
- Chạy tiến trình nền ẩn, không cài Windows service và không cài Docker/WSL.
- Bộ nhớ 128 MB, `allkeys-lru`; tắt RDB/AOF vì toàn bộ cache dựng lại được. Không dùng Redis như bản sao lưu DB.
- `tools/load-local-config.ps1` tự đọc cấu hình Redis local khi có file. Có thể đặt `$env:Redis__Enabled='false'` trước chạy API để tắt cache; loader tôn trọng lựa chọn này.
- Dừng đúng instance local bằng `./tools/stop-redis.ps1`.

## Cấu hình server khác

`Redis:Enabled` mặc định false trong appsettings. Để bật, cung cấp `Redis__Enabled=true`, `Redis__Connection` qua biến môi trường hoặc kho secret; không ghi connection có mật khẩu vào source. Connection chấp nhận tùy chọn ACL/TLS của [StackExchange.Redis](https://seredis.dev/Configuration.html). Dùng `Redis__Namespace` riêng cho môi trường; mặc định ứng dụng kết hợp tên môi trường với namespace `uniassets`.

Compose dùng `redis:8.2.10-alpine`, yêu cầu `REDIS_PASSWORD` trong `deploy/.env`, giới hạn cổng loopback/bộ nhớ và có healthcheck xác thực. Compose là cấu hình chuẩn bị sẵn, chưa được chạy thử trên máy Windows hiện tại. Không mở Redis trực tiếp ra Internet.

## Phân quyền và tính mới của dữ liệu

Key gồm namespace môi trường, schema v1, hash nhận diện provider/server/database, loại dữ liệu, generation và SHA-256 của principal + permission/scope hiệu lực + bộ lọc. Không dùng tên người dùng, từ khóa hoặc token thô làm key. Scope được sắp xếp ổn định; từ khóa/giá trị rỗng được chuẩn hóa theo ngữ nghĩa truy vấn.

Mỗi request vẫn kiểm tra phiên/token và quyền từ SQL Server. Đổi grant hoặc thu hồi quyền có hiệu lực ở request tiếp theo; cache ấm không cấp thêm quyền. Endpoint `GET /api/v1/cache/status` chỉ dành cho người có quyền `roles.manage` toàn trường, trả trạng thái kết nối và số hit/miss/failure/oversize, không trả endpoint, credential hoặc key.

Migration SQL Server `InitialSqlServer` tạo singleton `CacheGenerations` và trigger SQL Server trên các bảng ảnh hưởng báo cáo/danh mục: Assets, Rooms, Transfers, RepairTickets, Inventories, InventoryItems, InventoryAttachments, InventoryExtras, Units, PublishedAssets. Trigger đổi UUID generation trong cùng transaction, bao gồm INSERT/UPDATE/DELETE trực tiếp. TRUNCATE không kích hoạt trigger SQL Server; không dùng TRUNCATE khi app chạy. Rollback cũng rollback generation. Tài khoản DB chạy ứng dụng cần SELECT/UPDATE bảng generation cho cơ chế này.

Đọc generation và dữ liệu cùng SNAPSHOT (ALLOW_SNAPSHOT_ISOLATION đã bật). Cache miss chỉ ghi Redis sau khi transaction đọc đã commit. Nếu đọc cũ hoàn tất sau một lần ghi, nó chỉ điền key generation cũ; request tiếp theo lấy generation mới từ SQL Server. Không cần gọi xóa Redis sau commit, không mất invalidation khi Redis ngừng và không dùng `KEYS *`/`FLUSHALL`.

## Hành vi khi lỗi

Tái sử dụng một connection multiplexer qua DI singleton, timeout Redis mặc định 400 ms, không xếp hàng lệnh khi mất kết nối. Lỗi cache chuyển sang tải SQL Server; tạm bỏ qua cache 2 giây và client tự nối lại. Có coalescing trong từng tiến trình bằng 64 khóa giới hạn bộ nhớ, tránh tạo vô hạn semaphore theo từ khóa. Đây không phải khóa nghiệp vụ hoặc khóa phân tán giữa nhiều API instance.

JSON hỏng được bỏ qua và tái tạo; không coi lỗi payload là mất kết nối. Lỗi nghiệp vụ, SQL Server và cancellation không bị cache che đi. `health/ready` vẫn phụ thuộc SQL Server/schema; Redis là tùy chọn nên lỗi Redis không làm health check DB thất bại.

Metrics .NET meter `UniAssets.RedisCache`: `cache.hits`, `cache.misses`, `cache.failures`. Log cảnh báo lỗi được giới hạn tần suất và không in connection string/payload.

## Kiểm chứng

- Kết quả trước khi chuyển (30/10): 13 unit tests, 41 integration/browser tests với PostgreSQL và Redis thật riêng biệt, 20 Angular tests và 3 Python tests đã đạt.
- Các ca Redis gồm hit/miss/coalescing, TTL/jitter, JSON hỏng, payload quá lớn, cancellation, scope/filter/generation khác nhau, đổi grant và thu hồi quyền khi cache ấm, commit/rollback, stale fill, Redis ngừng/khởi động lại kể cả lần kết nối đầu khi server tắt.
- Fixture tự chạy Redis riêng với port/password/thư mục test riêng; không dừng/xóa cache Redis dev, không gọi flush và không ghi DB phát triển.
- Đo sau warm-up, 20 request mỗi chế độ trên DB test local: báo cáo giảm từ 10 command SQL Server xuống 1. Số đo tại `.local/verification/redis-cache-benchmark.json`; không suy ra sức chịu tải production.
- Đã kiểm tra trên bản dev thật: cache hit, tắt Redis vẫn trả đủ 4.402 hồ sơ và báo cáo, bật lại tự phục hồi không khởi động lại API. Kiểm tra chỉ đọc dữ liệu nghiệp vụ; biên nhận tại `.local/verification/redis-live-check.json`.
- Backup trước/sau migration được lưu trong `.local/backups`; đã khôi phục thử bản sau migration vào DB riêng. Giữ nguyên 4.402 hồ sơ, 7 tài khoản và 7 grant.
