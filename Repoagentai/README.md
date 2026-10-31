# Repoagentai — UniAssets

Bộ skill rút gọn cho **ASP.NET Core + Angular + PostgreSQL + Redis**, biên soạn từ các repo người dùng chọn và quy tắc nghiệp vụ UniAssets. Hai nguồn đầu thêm ngày 29/10/2026; bổ sung Supabase Studio ngày 30/10/2026.

Xác thực đã chốt: **RESTful API + JWT Bearer, OAuth2/OIDC Code + PKCE**, refresh token có rotation và cơ chế thu hồi phiên.

Đây là bộ hướng dẫn cho AI khi xây dựng/chuyển đổi dự án, chưa cài skill toàn cục. Xem [trạng thái và hướng dẫn chạy](../docs/Phat_trien_dotnet.md) và [tiến độ triển khai](../docs/Tien_do_dotnet.md) để biết các chức năng hiện có.

## Hai luật áp dụng cho mọi nhiệm vụ

Đọc hai luật này trước khi thực hiện công việc với bộ Repoagentai:

1. [Commit sau mỗi nhiệm vụ/chức năng, tiêu đề bằng tiếng Việt](01-luat-git-commit.md).
2. [Kiểm tra lại logic và xác minh trước khi bàn giao](02-luat-kiem-tra-logic.md).

Thứ tự hoàn tất: triển khai → xem lại logic → chạy kiểm tra phù hợp → sửa lỗi nếu có → commit → bàn giao. Các file trong thư mục này cần được công cụ AI đọc hoặc nạp vào cấu hình hướng dẫn; chỉ lưu file không tự kích hoạt luật.

Kế hoạch áp dụng stack và triển khai từng chức năng: [03-ke-hoach-trien-khai.md](03-ke-hoach-trien-khai.md).

## Chọn skill theo công việc

| Skill | Khi đọc | Nguồn |
|---|---|---|
| [uniassets-domain](skills/uniassets-domain/SKILL.md) | Phân quyền, tài sản, bàn giao, sửa chữa, kiểm kê, báo cáo và kế hoạch chuyển đổi | Nghiệp vụ dự án + tổng hợp kiểm thử |
| [dotnet-api](skills/dotnet-api/SKILL.md) | API, xác thực, application service, transaction | awesome-cursorrules, đã bỏ phụ thuộc ABP |
| [angular-app](skills/angular-app/SKILL.md) | Component, form, routing, HTTP, state | Cả hai repo |
| [sqlserver-data](skills/sqlserver-data/SKILL.md) | EF Core SQL Server, migration, giao dịch và cạnh tranh | Điều chỉnh cho stack hiện hành |
| [postgresql-data](skills/postgresql-data/SKILL.md) | Chỉ nguồn PostgreSQL cũ/phục hồi | Lưu trữ |
| [redis-cache](skills/redis-cache/SKILL.md) | Cache, invalidation, lỗi Redis, rate limit | Bổ sung cho stack; không phải skill Redis chép từ hai repo |
| [admin-ui-ux](skills/admin-ui-ux/SKILL.md) | Dashboard, bảng dữ liệu, biểu mẫu, responsive, accessibility | ui-ux-pro-max-skill |
| [supabase-studio-ui](skills/supabase-studio-ui/SKILL.md) | Thiết kế lại UI quản trị: layout, bảng, panel chi tiết, form chưa lưu và lỗi tải/lưu | Supabase Studio, chuyển thể sang Angular |

Chỉ đọc skill liên quan; không nạp toàn bộ bộ hướng dẫn cho một thay đổi nhỏ. Với tính năng nghiệp vụ, đọc `uniassets-domain` trước rồi chọn skill kỹ thuật cần dùng.

## Cách dùng ngay trong dự án

Ví dụ prompt, tính đường dẫn từ thư mục gốc dự án:

```text
Đọc Repoagentai/skills/uniassets-domain/SKILL.md,
Repoagentai/skills/dotnet-api/SKILL.md và
Repoagentai/skills/sqlserver-data/SKILL.md.
Triển khai API bàn giao bằng ASP.NET Core + PostgreSQL;
áp dụng kiểm tra quyền theo đơn vị và kiểm thử xác nhận/hủy đồng thời.
```

```text
Đọc Repoagentai/skills/angular-app/SKILL.md và
Repoagentai/skills/admin-ui-ux/SKILL.md.
Xây màn hình kiểm kê Angular từ API thật, hỗ trợ lưu nháp,
ảnh minh chứng, lỗi xung đột và trạng thái đã chốt.
```

Khi thiết kế lại UI theo Supabase Studio, đọc thêm `skills/supabase-studio-ui/SKILL.md` cùng `angular-app` và `admin-ui-ux`. Skill mới là hướng dẫn thiết kế; thêm skill không tự thay UI hoặc kết nối Supabase.

Để AI tự phát hiện skill, dùng cơ chế cài skill của công cụ đang dùng; riêng thư mục `Repoagentai` không tự kích hoạt chúng. Không cần đổi tên các skill hoặc chép toàn bộ repo gốc vào dự án.

## Nguyên tắc chung

- Stack đích do người dùng chọn; chọn phiên bản .NET/Angular/PostgreSQL/Redis khi bắt đầu triển khai, kiểm tra tương thích bằng tài liệu chính thức và khóa phiên bản trong cấu hình/lockfile. Không mặc định các phiên bản trong nguồn là phù hợp.
- Giữ nghiệp vụ và dữ liệu; sửa lỗi đã phát hiện thay vì chuyển nguyên lỗi sang stack mới.
- Ưu tiên một backend chia module nghiệp vụ; thêm framework, store hoặc hạ tầng khi có nhu cầu cụ thể. Không bắt buộc ABP, microservices, CQRS hoặc NgRx.
- PostgreSQL giữ dữ liệu chuẩn. Redis dùng cho dữ liệu có thể dựng lại; phạm vi quyền và trạng thái nghiệp vụ vẫn phải được kiểm tra tại backend.
- Nội dung rút gọn không kèm công cụ tìm kiếm Python, CSV thiết kế, CLI, font hoặc asset của UI/UX Pro Max; không gọi các script chưa được đóng gói.

Xem [SOURCES.md](SOURCES.md) để biết nội dung đã giữ, đã bỏ, các bổ sung và giấy phép nguồn.
