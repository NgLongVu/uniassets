# SQL Server cho bản .NET

Theo yêu cầu đổi stack ngày 31/10/2026, bản .NET dùng SQL Server thay PostgreSQL. Angular, REST/JWT/OIDC PKCE và Redis giữ nguyên.

## Xem dữ liệu bằng SSMS

- Server type: Database Engine.
- Server name: `(localdb)\MSSQLLocalDB`.
- Authentication: Windows Authentication; không nhập tài khoản PostgreSQL.
- Chọn Connect, mở Databases → UniAssets → Tables.
- Chuột phải `dbo.PublishedAssets` → Select Top 1000 Rows để xem hồ sơ công khai; `dbo.AspNetUsers` chứa tài khoản, mật khẩu là hash.
- LocalDB chỉ dùng phát triển trên máy hiện tại, chạy theo tài khoản Windows; không dùng cấu hình này làm máy chủ production hoặc kết nối từ máy khác. [Tài liệu Microsoft](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/sql-server-express-localdb).

```powershell
./tools/start-sqlserver.ps1
./tools/start-redis.ps1
./tools/manage-db.ps1 -Action migrate
./tools/run-api.ps1
# Terminal khác
. ./tools/use-dev-tools.ps1
npm.cmd --prefix web start
```

Kết nối local lưu ở `.local/sqlserver-development.json`, đã ignore. Windows Authentication không cần lưu mật khẩu DB. Muốn chạy SQL Server khác, đặt `Database__Provider=SqlServer` và `ConnectionStrings__Main` trong môi trường, không đưa secret vào source.

## Dữ liệu và khả năng phục hồi

4.402 dòng hồ sơ công khai, 7 tài khoản, 7 grant và tất cả dữ liệu liên quan được sao chép từ PostgreSQL sang `UniAssets`. Đối chiếu SHA-256 từng dòng trên tất cả cột, chuẩn hóa thời điểm UTC; không in nội dung nhạy cảm. Giữ nguyên ID, hash mật khẩu, security stamp và trạng thái; không sinh dữ liệu nghiệp vụ giả. Bảng nghiệp vụ trống vẫn trống.

Sao lưu SQL Server và thử phục hồi vào DB riêng bằng `./tools/backup-sqlserver.ps1 -VerifyRestore`; file `.bak` ở `.local/backups`, không commit. Quy trình chạy RESTORE, đối chiếu số bản ghi và DBCC CHECKDB, rồi xóa DB phục hồi riêng.

Backup/restore dùng SQL Server trong `.local/sqlserver-development.json` (mặc định LocalDB). Chuyển dữ liệu sang máy khác:

1. Máy có dữ liệu: `./tools/backup-sqlserver.ps1`, chép file `.bak` in ra (USB/Drive, không commit).
2. Máy mới: cài SQL Server cùng phiên bản hoặc mới hơn, cấu hình `.local/sqlserver-development.json`, rồi `./tools/restore-sqlserver.ps1 -BackupFile <đường dẫn .bak>`. Nếu DB đã có, script từ chối; thêm `-Replace` để ghi đè.
3. `npm start` để cập nhật schema theo code hiện tại.

Với SQL Express chạy bằng dịch vụ Windows, đặt file `.bak` ở thư mục dịch vụ đọc/ghi được (ví dụ `C:\SqlBackups`) nếu gặp lỗi quyền truy cập.

Nguồn PostgreSQL đã backup và phục hồi thử thành công; file dump giữ trong `.local/backups`. Theo yêu cầu dọn dẹp, đã gỡ bộ cài PostgreSQL/pgAdmin, cluster DB và cấu hình PostgreSQL local. Không chạy hai API cùng ghi hai nguồn. Sau khi bắt đầu ghi SQL Server, quay về PostgreSQL cần chuyển phần dữ liệu phát sinh và đối chiếu lại, không chỉ đổi connection string.

Công cụ chuyển đổi một lần và provider/migration PostgreSQL cũ đã gỡ khỏi source sau khi đối chiếu và xác minh backup. Hệ thống chỉ hỗ trợ SQL Server; lịch sử công cụ còn trong Git. Muốn khôi phục nguồn cũ cần chuẩn bị môi trường PostgreSQL riêng, không thể đổi connection string của ứng dụng hiện tại sang PostgreSQL.

## Logic SQL Server và Redis

- Migration hiện hành ở `src/UniAssets.SqlServer.Migrations`, giữ nguyên lịch sử và snapshot SQL Server. Không còn provider hay migration PostgreSQL trong ứng dụng.
- Unicode `nvarchar`, decimal chính xác, `datetimeoffset`, collation `Latin1_General_100_BIN2` giữ phân biệt hoa/thường và dấu như dữ liệu nguồn. Unique grant không bỏ qua NULL; unique phiếu pending, FK và CHECK vẫn bảo vệ dữ liệu.
- `sp_getapplock` theo transaction thay advisory lock cho bảo mật, nghiệp vụ và đổi token; khóa có thời gian chờ hữu hạn. Xung đột/khóa thất bại trả 409.
- Redis vẫn cache báo cáo và hồ sơ theo principal/scope/filter. Key tách theo provider/server/database. Trigger DML SQL Server đổi generation trong cùng transaction; rollback không làm thay đổi generation.
- Database bật `ALLOW_SNAPSHOT_ISOLATION`; cache đọc generation và dữ liệu bằng SNAPSHOT để tránh điền dữ liệu cũ vào key mới. Không dùng TRUNCATE, tắt trigger hoặc sửa CacheGenerations bằng tay khi app chạy; TRUNCATE SQL Server không kích hoạt trigger DML. Các thao tác bảo trì đó phải chủ động đổi generation trong cùng quy trình.
- EF tắt OUTPUT trực tiếp trên các bảng có trigger theo [hướng dẫn EF Core SQL Server](https://learn.microsoft.com/en-us/ef/core/providers/sql-server/).

## Kiểm thử

`./tools/test-dotnet.ps1` build Angular, chạy frontend và .NET/integration/browser tests. Fixture tạo `uniassets_test_<GUID>` riêng trong LocalDB và Redis riêng, tự dọn sau test. Không dùng UniAssets làm DB test. Cổng 5180/4200 phải trống. Server test riêng cấu hình bằng `UNIASSETS_TEST_SQLSERVER`, cần quyền tạo/xóa database test.

Docker Compose dùng SQL Server Developer cho môi trường phát triển; cần chấp nhận điều khoản Microsoft qua `MSSQL_ACCEPT_EULA=Y` và tự đặt `MSSQL_SA_PASSWORD` mạnh. Compose không được kiểm chứng trên máy hiện tại vì chưa có Docker. Không dùng Developer edition cho production.

Kết quả xác minh 31/10/2026: Angular build đạt, 20 Angular tests, 13 .NET unit tests và 41 integration/browser tests đạt trên SQL Server/Redis riêng. Đăng nhập bằng tài khoản đã chuyển và kiểm tra UI thực tế: admin thấy 4.402 hồ sơ, faculty ngoài scope thấy 0; tìm kiếm Unicode/phân trang đạt. Đích có 10 cache triggers, snapshot ON, tất cả FK/CHECK được bật và trusted. Backup SQL Server đã RESTORE vào DB riêng, đối chiếu 4.402 hồ sơ/7 tài khoản/7 grant và DBCC CHECKDB đạt.

## Tiếp nhận hồ sơ công khai

Tại Tài sản → Đối soát và tiếp nhận, người dùng có quyền đọc nguồn và tạo tài sản ở đơn vị đích nhập thông tin của **một** tài sản đã kiểm chứng: mã, tên, loại, nguyên giá, tình trạng, đơn vị quản lý và căn cứ đối soát. Ngày mua/bảo hành không bắt buộc; tài sản mới chưa bố trí phòng. Không suy diễn số lượng/giá/tình trạng từ cột gốc của một nhóm.

Tạo tài sản, liên kết `PublishedAssetIntakes` và audit trong cùng transaction. Mã yêu cầu giúp gửi lại không tạo trùng; mã tài sản unique. Một dòng nguồn có thể liên kết nhiều tài sản riêng biệt đã đối soát, không phải nhập cả nhóm tự động. Hồ sơ gốc giữ nguyên; lịch sử tiếp nhận chỉ trả các tài sản trong phạm vi được xem.

Migration `PublishedAssetIntake` bổ sung bảng provenance, không tự tiếp nhận bất kỳ hồ sơ nào. Không seed dữ liệu minh họa vào UniAssets. Đã gỡ script/lệnh seed cũ; kiểm thử dùng fixture DB riêng.

## Khóa nghiệp vụ theo phạm vi

Các thao tác tài sản, bàn giao, sửa chữa và kiểm kê chia sẻ gate `operations`, sau đó lấy khóa transaction theo tài sản, phòng và phiếu/đợt liên quan, theo thứ tự ổn định. Thay đổi cây đơn vị lấy gate exclusive vì ảnh hưởng toàn bộ phạm vi. Các tài sản/phòng không liên quan có thể qua bước xử lý nghiệp vụ đồng thời. Cùng một phòng kiểm kê vẫn được bảo vệ trước thay đổi vị trí/tình trạng tài sản.

Tập khóa được tính lại sau khi chờ; nếu tài sản hoặc phiếu đổi phòng làm tập khóa khác, request trả 409 để tải lại thay vì thao tác với thiếu khóa. Ghi SQL trực tiếp phải tuân thủ cùng quy trình hoặc chỉ chạy bảo trì khi app dừng. Trigger generation vẫn có một hàng chung trong giao dịch ghi; chưa có benchmark tải production và không khẳng định mọi thao tác ghi chạy song song hoàn toàn.

Kiểm thử bổ sung: giữ khóa một tài sản rồi sửa tài sản độc lập; đổi phòng trong lúc request đợi; hai đợt kiểm kê cùng phòng; chốt kiểm kê đồng thời xác nhận bàn giao. Khóa có chủ sở hữu transaction, tự nhả khi commit/rollback, thời gian chờ 15 giây. [Quy tắc sp_getapplock của Microsoft](https://learn.microsoft.com/en-us/sql/relational-databases/system-stored-procedures/sp-getapplock-transact-sql).

Muốn phục hồi dump PostgreSQL cũ về sau cần chuẩn bị PostgreSQL riêng và dùng pg_restore; bộ cài/công cụ local cũ đã được gỡ. Các script start/stop/backup PostgreSQL cũ đã xóa khỏi cây mã nguồn; có thể tra cứu trong lịch sử Git.


Menu “Hồ sơ công khai” đã gỡ; luồng đối soát nằm tại `/assets/intake` trong mục Tài sản. Đường dẫn `/published-assets` cũ chuyển hướng và giữ từ khóa/trang. Các bảng nguồn và provenance vẫn giữ để tra cứu căn cứ. Khi kiểm tra ngày 31/10/2026, DB hiện hành có 4.402 hồ sơ nguồn, 0 bản ghi đối soát/tiếp nhận và 0 tài sản quản lý, vì vậy không có hồ sơ đã đối soát để chuyển hàng loạt. Xác nhận tiếp nhận một tài sản đã kiểm tra sẽ ghi ngay `Assets`, liên kết nguồn và audit trong cùng transaction; không có bước chờ chuyển tiếp.


Cập nhật chuyển dữ liệu theo yêu cầu: 4.402 dòng nguồn TTN_PUBLIC_2025 được chuyển sang Assets ở trạng thái Chưa đối soát; xóa các dòng nguồn này và đơn vị hồ sơ riêng sau đối chiếu. Xem [quy tắc chuyển nguồn và giới hạn nguyên giá](Chuyen_ho_so_nguon.md). Giữ sáu nguồn mô phỏng phục vụ các tiếp nhận đã có.
