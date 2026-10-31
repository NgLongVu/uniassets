# Hướng dẫn làm việc với UniAssets

- Đọc `Repoagentai/01-luat-git-commit.md` và `Repoagentai/02-luat-kiem-tra-logic.md` trước khi thay đổi code. Hoàn thành chức năng phải review logic, chạy kiểm tra phù hợp rồi commit với tiêu đề tiếng Việt. Nếu chưa có Git, báo rõ và không tự init.
- Stack mới đã chốt: .NET 10 / Angular 22 / SQL Server / Redis; RESTful API + JWT/OIDC Code + PKCE. Kế hoạch: `Repoagentai/03-ke-hoach-trien-khai.md`.
- Code hiện hành ở `src/`, `web/`, `tests/`, `deploy/`; bản Node.js cũ đã gỡ khỏi cây mã nguồn, chỉ còn trong lịch sử Git. Không chuyển dữ liệu thật hoặc reset tài khoản khi chưa có yêu cầu tương ứng.
- Chọn skill cần thiết từ `Repoagentai/skills/`: `uniassets-domain` cho nghiệp vụ; `dotnet-api`, `angular-app`, `sqlserver-data` cho dữ liệu hiện hành, `postgresql-data` chỉ khi đọc nguồn cũ, `redis-cache`, `admin-ui-ux` theo phần thay đổi.
- Khi thiết kế lại UI theo Supabase Studio, đọc thêm `Repoagentai/skills/supabase-studio-ui/SKILL.md`; đây là bản chuyển thể cho Angular, không đổi stack hoặc tự tích hợp dịch vụ Supabase.
- Hướng dẫn chạy và giới hạn hiện tại: `docs/Phat_trien_dotnet.md`. Dùng `. ./tools/use-dev-tools.ps1` để chọn SDK/Node portable nếu có; không commit `.tools`, `.local`, certificate, token hoặc mật khẩu.
- `tools/test-dotnet.ps1` build Angular, chạy frontend tests và .NET tests. Integration/browser tests dùng DB test riêng và các cổng 5180/4200; SQL Server LocalDB phải sẵn sàng. Không dùng DB thật để test.

- Theo yêu cầu ngày 31/10/2026 đã đổi sang SQL Server. Đọc `docs/SQL_Server_dotnet.md`; migration SQL Server riêng, PostgreSQL chỉ giữ nguồn/phục hồi. Không tự quay về stack cũ.
