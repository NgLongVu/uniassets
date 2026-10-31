# Phát triển bản hiện hành

Stack: .NET 10, Angular 22, SQL Server, Redis. [README](../README.md) là điểm bắt đầu; [SQL Server](SQL_Server_dotnet.md) là hướng dẫn DB hiện hành.

- `. ./tools/use-dev-tools.ps1` chọn SDK .NET/Node portable nếu có.
- `dotnet restore UniAssets.sln --locked-mode`, `npm.cmd --prefix web ci` để chuẩn bị.
- `npm.cmd start` chạy toàn bộ môi trường. Hoặc chạy `tools/start-sqlserver.ps1`, `tools/start-redis.ps1`, `tools/manage-db.ps1 -Action migrate`, `tools/run-api.ps1` và `npm.cmd --prefix web start` riêng.
- `npm.cmd test` hoặc `./tools/test-dotnet.ps1` kiểm thử trên DB test riêng. Dừng API/web trước; test dùng cổng 5180/4200 và Microsoft Edge.
- `npm.cmd run db:backup` sao lưu SQL Server và phục hồi thử DB riêng. Không dùng seed để tạo dữ liệu vào DB hiện hành.
- `tools/manage-db.ps1 -Action init-admin` chỉ dành cho database mới hoàn toàn; từ chối khi đã có tài khoản, không reset dữ liệu hiện có.

Môi trường local dùng Windows Authentication và LocalDB theo tài khoản Windows hiện tại. Cấu hình DB/Redis ở `.local`, không commit. Biến môi trường `Database__Provider=SqlServer` và `ConnectionStrings__Main` dùng cho server riêng. Compose tùy chọn chưa được kiểm chứng trên máy hiện tại do chưa có Docker.

Tài liệu giai đoạn PostgreSQL ở `docs/archive`; bản Node.js và hướng dẫn của bản đó đã gỡ khỏi cây mã nguồn, còn trong lịch sử Git. Không dùng các lệnh trong tài liệu lưu trữ để chạy bản hiện hành.
