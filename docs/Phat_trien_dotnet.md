# Phát triển bản hiện hành

Stack: .NET 10, Angular 22, SQL Server, Redis. [README](../README.md) là điểm bắt đầu; [SQL Server](SQL_Server_dotnet.md) là hướng dẫn DB hiện hành.

- `. ./tools/use-dev-tools.ps1` chọn SDK .NET/Node portable nếu có.
- `dotnet restore UniAssets.sln --locked-mode`, `npm.cmd --prefix web ci` để chuẩn bị.
- `npm.cmd start` chạy toàn bộ môi trường và tự mở giao diện sau khi API/Angular sẵn sàng; nhấp đúp `Mo-UniAssets.cmd` có tác dụng tương tự. Lệnh dùng SQL Server trong `.local/sqlserver-development.json`, không chuyển SQL Express đã cấu hình về LocalDB. Nếu phiên dự án đã chạy, mở lại giao diện; cổng thuộc ứng dụng khác được báo rõ, không tự tắt tiến trình. `npm start -- -NoBrowser` bỏ bước mở trình duyệt. Hoặc chạy `tools/start-sqlserver.ps1`, `tools/start-redis.ps1`, `tools/manage-db.ps1 -Action migrate`, `tools/run-api.ps1` và `npm.cmd --prefix web start` riêng.
- `npm.cmd test` hoặc `./tools/test-dotnet.ps1` kiểm thử trên DB test riêng. Dừng API/web trước; test dùng cổng 5180/4200 và Microsoft Edge.
- `npm.cmd run db:backup` sao lưu SQL Server và phục hồi thử DB riêng. Chỉ nạp dữ liệu kiểm thử vào DB hiện hành khi có yêu cầu chủ động; xem [bộ dữ liệu kiểm thử web](Du_lieu_kiem_thu_web.md).
- `tools/manage-db.ps1 -Action init-admin` chỉ dành cho database mới hoàn toàn; từ chối khi đã có tài khoản, không reset dữ liệu hiện có.

Môi trường local dùng Windows Authentication và LocalDB theo tài khoản Windows hiện tại. Cấu hình DB/Redis ở `.local`, không commit. Biến môi trường `Database__Provider=SqlServer` và `ConnectionStrings__Main` dùng cho server riêng. Compose tùy chọn chưa được kiểm chứng trên máy hiện tại do chưa có Docker.

Tài liệu và SQL tạo schema của phiên bản cũ đã gỡ khỏi cây mã nguồn, còn trong lịch sử Git. Schema hiện hành chỉ quản lý bằng EF Core migrations; không chạy lại SQL của phiên bản Node.js.

## Bố trí nghiệp vụ và quy tắc sau rà soát

- API có controller riêng cho tài sản, cơ cấu/phòng, bàn giao, sửa chữa, kiểm kê, hồ sơ công khai và báo cáo. Mỗi controller chỉ nhận interface của module trong `src/UniAssets.Application/Operations/Services.cs`; DTO ở `Contracts.cs`.
- Service tương ứng nằm trong `src/UniAssets.Infrastructure/Operations/`. `OperationModule`, `OperationLocks` và `CachedReads` dùng chung DbContext theo request, transaction, khóa tài nguyên, kiểm tra scope/phiên bản, audit và snapshot cache. Các module không tạo DbContext riêng hoặc gọi nhau để ghi dữ liệu ngoài transaction.
- Quyền trên phiếu được tính theo từng quyền hành động và grant: giảng viên theo người tạo, kỹ thuật viên theo người được giao, quản lý theo đơn vị được cấp. Quyền đọc từ vai trò khoa không mở rộng quyền sửa/xóa từ vai trò giảng viên, kể cả cùng đơn vị.
- Tiếp nhận từ hồ sơ công khai cần đọc nguồn và có cả quyền tạo/đọc tài sản tại đơn vị đích ngay trước lần ghi đầu tiên. Gửi lại cùng request ID/nội dung chỉ trả hồ sơ đã tạo khi người dùng còn quyền; nếu tài sản đã chuyển đơn vị thì kiểm tra thêm quyền đọc tại vị trí hiện tại. Không tạo lại hồ sơ khi gửi trùng.
- Ảnh kiểm kê phải giải mã được bằng SkiaSharp và khớp MIME PNG/JPEG: tối đa 5 MB, 8192 pixel mỗi chiều, 16 triệu pixel, một khung hình; tối đa hai lượt giải mã đồng thời. Giữ tối đa năm ảnh mỗi dòng và khóa ảnh sau chốt như trước. Bản Windows đã kiểm thử; package native Linux đã khai báo, triển khai Linux/Compose cần kiểm chứng ở môi trường tương ứng.
- Phân trang tài khoản thống nhất giới hạn trang 1–100000, kích thước 1–100; giá trị vượt giới hạn được đưa về biên, không gây tràn số.
