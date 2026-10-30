# Nguồn, cách lọc và phần bổ sung

Hai nguồn ban đầu đọc ngày **29/10/2026** qua GitHub connector, nhánh `main`. Các liên kết trỏ nhánh có thể thay đổi; Git blob SHA ghi kèm khi có sẵn. Nguồn Supabase bổ sung ngày **30/10/2026**, nhánh `master`, commit cố định ghi trong mục riêng bên dưới.

## PatrickJS/awesome-cursorrules

Repo: https://github.com/PatrickJS/awesome-cursorrules — giấy phép **CC0-1.0**, bản thông báo gốc ở [licenses/awesome-cursorrules-CC0.txt](licenses/awesome-cursorrules-CC0.txt).

| File đã chọn đọc | Nội dung giữ | Blob SHA |
|---|---|---|
| [ASP.NET ABP](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/aspnet-abp-cursorrules-prompt-file.mdc) | Phân tầng nghiệp vụ, DI, async, EF Core, DTO, validation, API/test | e017666dc3bc9c6852b81ff206b0db54b324a61c |
| [Angular TypeScript](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/angular-typescript-cursorrules-prompt-file.mdc) | Kiểu dữ liệu, quy ước dự án, code dễ bảo trì | 593f26a476cfbb03f045cb4ab8b69e406e915ae7 |
| [PostgreSQL](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/postgresql.mdc) | Timestamp, constraint, query tham số, index, migration, transaction | ce6edd82e06ceef86fd8a0b3078717ee05b0181d |
| [Clean code](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/clean-code.mdc) | Tên rõ nghĩa, trách nhiệm gọn, nguồn logic thống nhất | ec44ee3b02f04d8b36528a7a6903ddf3bac4d6f9 |
| [Anti-overengineering](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/anti-overengineering.mdc) | Thay đổi đúng yêu cầu, tránh framework/abstraction thừa | 0e18130be5e2219512143504513af143fa2b17d4 |
| [Security](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/security-devsecops-ssdls-appsec.mdc) | Secret phía server, password hash, query an toàn, quyền tối thiểu | 4f83ed60440ced7e8309620fbd0a63d9e4cc3c31 |
| [Playwright E2E](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/playwright-e2e-testing-cursorrules-prompt-file.mdc) | Test theo luồng người dùng, selector ổn định, auto-wait, lỗi và thành công | 73cf80072e54455b0b47aae31cd5c905167ec51c |

Đã loại: persona dài; yêu cầu mô tả suy nghĩ; cố định Angular 18/Jest; helper `forNext` riêng repo; giới hạn dòng/tham số máy móc; bắt buộc ABP/OpenIddict/AutoMapper/distributed cache cho mọi trường hợp; tự thêm WAF/RASP/compliance stack; số lượng test cố định. Không chọn Angular Novo Elements hoặc Cloudflare/Hono vì không phù hợp stack đích.

## nextlevelbuilder/ui-ux-pro-max-skill

Repo: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill — giấy phép **MIT**, giữ nguyên thông báo tại [licenses/ui-ux-pro-max-MIT.txt](licenses/ui-ux-pro-max-MIT.txt).

| File đã chọn đọc | Nội dung giữ | Blob SHA nếu có |
|---|---|---|
| [SKILL.md](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md) | Ưu tiên accessibility, interaction, layout, form; design system trước màn hình mới | 41f8e2fd7f8c568228d0b55186ebe3f7b4007377 |
| [Quick reference](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/references/quick-reference.md) | Focus, lỗi form, responsive, trạng thái dữ liệu, motion, chart | 7acc7e7540ca6981d878a90aae4455c1638e2385 |
| [Angular stack](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/data/stacks/angular.csv) | Standalone, signals/computed, typed form, lazy route, HTTP interceptor, feature folder | 5a1878dbee2b3c55c6468cbb18699b84d1a8c4d2 |

Đã loại: CLI/install script, search engine và các CSV catalogue, framework khác, kho font/icon, phong cách landing page và animation nặng không phục vụ ứng dụng quản trị. Không kèm hay gọi `search.py`; không hứa giữ chức năng tìm kiếm của bản đầy đủ. Kiểm tra tương thích Angular khi triển khai thay vì coi nhãn version trong CSV là yêu cầu dự án.

## Supabase/supabase

Repo người dùng chọn: https://github.com/supabase/supabase. Đọc qua GitHub connector ngày **30/10/2026**; nhánh `master`, commit **9e3471dcbb54e0dbf4661dd0738c555c44733380**. Repo có nhiều skill ở `.agents/skills`; bản này chọn nhóm Studio phù hợp yêu cầu thiết kế lại UI, không sao chép toàn bộ monorepo.

Giấy phép gốc **Apache-2.0**, kèm thông báo Copyright 2024 Supabase; bản LICENSE nguyên văn tại [licenses/supabase-Apache-2.0.txt](licenses/supabase-Apache-2.0.txt). Các file chuyển thể có ghi rõ đã thay đổi; không dùng tên/nhãn hiệu để thể hiện là sản phẩm được Supabase bảo trợ.

Skill tạo tại [skills/supabase-studio-ui/SKILL.md](skills/supabase-studio-ui/SKILL.md). Nội dung được rút gọn, diễn giải bằng tiếng Việt và chuyển từ React/Studio sang Angular/UniAssets. Bảng ánh xạ và liên kết nguồn cố định nằm ở [references/angular-mapping.md](skills/supabase-studio-ui/references/angular-mapping.md).

| File nguồn trong commit trên | Nội dung được chọn |
|---|---|
| `.agents/skills/studio-ui-patterns/SKILL.md` | Layout, form, table, navigation, card, alert và sheet |
| `apps/design-system/content/docs/ui-patterns/layout.mdx` | Breadcrumb, độ rộng theo nội dung, đặt hành động theo toolbar |
| `apps/design-system/registry/default/example/page-layout-list.tsx` | Đối chiếu ví dụ bố trí danh sách và menu thao tác |
| `apps/design-system/content/docs/ui-patterns/tables.mdx` | Khi chọn table, data table hoặc grid |
| `apps/design-system/content/docs/ui-patterns/modality.mdx` | Dialog/sheet, form chưa lưu và đóng panel |
| `.agents/skills/studio-error-handling/SKILL.md` | Phân loại lỗi ở data layer, phân biệt lỗi tải/ghi |
| `.agents/skills/studio-queries/SKILL.md` | Cancellation, tách fetch/mutation, cập nhật dữ liệu sau ghi |
| `.agents/skills/studio-e2e-tests/SKILL.md` | Selector có tên và waiter trước thao tác, tránh race |

Giữ nguyên tắc thiết kế, không chép component JSX, dữ liệu demo, React hooks, package hoặc script chạy/reset DB của Supabase. Sidebar nghiệp vụ, ánh xạ Angular Material/RxJS, JWT hiện có và các tình huống bàn giao/sửa chữa/kiểm kê là điều chỉnh riêng theo UniAssets. Bổ sung skill không thay UI đang chạy hoặc cấu hình Supabase Auth/hosting/database. Các skill React Hook Form, ClickHouse, telemetry và công cụ nội bộ Studio không được cài vì không phù hợp phạm vi này.

## Bổ sung và điều chỉnh cho dự án

- `redis-cache`: nội dung tổng hợp thêm; không tìm thấy rule Redis chuyên biệt trong danh mục `rules` đã kiểm tra. Nguồn ASP.NET có nhắc distributed cache nhưng không đủ thành quy trình Redis đầy đủ.
- `uniassets-domain`: từ tài liệu và review mã nguồn dự án ở cuộc hội thoại này; không thuộc nghiệp vụ upstream. Bổ sung kiểm thử lỗ hổng mật khẩu/quyền, ownership, trạng thái kết thúc, transaction và cạnh tranh cập nhật.
- EF Core/Npgsql, concurrency PostgreSQL, cache invalidation và phương án chuyển stack là điều chỉnh kỹ thuật, không phải trích nguyên văn từ hai repo.
- Rule bộ nguồn là tài liệu tham khảo; không mang theo quyền thực thi script, thay hệ điều hành, gửi dữ liệu hoặc thay đổi ứng dụng ngoài yêu cầu.

## Tra cứu chính thức khi triển khai

Không coi bộ rút gọn là tài liệu API theo phiên bản. Tra cứu đúng phiên bản đã khóa tại [ASP.NET Core](https://learn.microsoft.com/aspnet/core/), [EF Core](https://learn.microsoft.com/ef/core/), [Npgsql](https://www.npgsql.org/efcore/), [Angular](https://angular.dev/), [PostgreSQL](https://www.postgresql.org/docs/) và [Redis](https://redis.io/docs/latest/). Các liên kết này là điểm tra cứu, không phải tuyên bố đã kiểm tra mọi API tại ngày đóng gói.
