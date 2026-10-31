# Ánh xạ Supabase Studio sang Angular

Bản chuyển thể cho UniAssets, ngày 30/10/2026. Các lựa chọn Angular và ràng buộc nghiệp vụ dưới đây là điều chỉnh của dự án; không được hiểu là yêu cầu cài dependency từ Supabase.

| Mẫu upstream | Cách áp dụng trong dự án |
|---|---|
| PageContainer / PageHeader / PageSection | Component/layout Angular dùng chung, chiều rộng và spacing qua SCSS token; tránh copy JSX |
| Breadcrumbs / PageNav / NavMenu | RouterLink, trạng thái active, route con và query params; menu có tên truy cập |
| Table / Data Table / Data Grid | HTML table hoặc Angular Material; phân trang/lọc API, chỉ chọn grid khi cần |
| FormItemLayout / react-hook-form / zod | Typed reactive forms, component trường dùng chung, validator và lỗi ProblemDetails; API tiếp tục xác minh đầu vào |
| Sheet / Dialog / dirty-close helpers | Panel hoặc Angular CDK/Material Dialog phù hợp, một close guard, focus và xác nhận bỏ thay đổi |
| React Query queryOptions / query keys | Service HttpClient có DTO, RxJS quản lý truy vấn và hủy request; signals cho state; không cài TanStack chỉ để theo ví dụ |
| Mutation onSuccess / invalidation | Sau ghi thành công tải lại danh sách/chi tiết/tổng hợp liên quan; không tự retry mutation |
| AlertError / ErrorMatcher / toast | Component lỗi có kiểu + hành động thử lại; phân biệt lỗi tải với lỗi ghi, giới hạn vùng bị chặn |
| Studio E2E fixture | Dùng fixture SQL Server/Kestrel của UniAssets, không chạy lệnh pnpm hoặc reset DB theo upstream |

## Tác vụ áp dụng

- **Tài sản:** toolbar tìm/lọc + tổng kết quả; bảng nhận diện mã/tên, vị trí và trạng thái; mở hồ sơ chi tiết mà giữ ngữ cảnh danh sách.
- **Bàn giao:** nơi giao/nhận rõ ràng; pending có hành động nhận/hủy theo quyền; điều chỉnh đích phiếu đã nhận vẫn là command có kiểm soát.
- **Sửa chữa:** bước hiện tại, người được giao, kết quả và bước tiếp theo; tách chi phí đang ghi nhận với đã xác nhận.
- **Kiểm kê:** số đã kiểm/chưa kiểm/chênh lệch, lọc nhóm, ảnh xem lớn; sau chốt khóa ghi, vẫn xem/tải minh chứng.
- **Tài khoản:** hồ sơ, vai trò/phạm vi và bảo mật là các nhóm riêng; không trộn Lưu hồ sơ với khóa/đặt lại mật khẩu.

Đây là ánh xạ nghiệp vụ UniAssets, không phải các màn hình có sẵn trong Supabase.

## Nguồn đã đối chiếu

Snapshot upstream: `supabase/supabase`, nhánh `master`, commit `9e3471dcbb54e0dbf4661dd0738c555c44733380`.

- [studio-ui-patterns/SKILL.md](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/.agents/skills/studio-ui-patterns/SKILL.md): lựa chọn bố cục, form, bảng, card, alert và panel.
- [Layout](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/apps/design-system/content/docs/ui-patterns/layout.mdx): breadcrumb, chiều rộng theo nội dung và vị trí hành động.
- [Demo danh sách](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/apps/design-system/registry/default/example/page-layout-list.tsx): bố cục filter bên trái, hành động bên phải và menu từng dòng.
- [Tables](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/apps/design-system/content/docs/ui-patterns/tables.mdx): chọn table/data table/grid theo tương tác thực tế.
- [Modality](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/apps/design-system/content/docs/ui-patterns/modality.mdx): dialog so với sheet và xử lý form chưa lưu.
- [studio-error-handling](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/.agents/skills/studio-error-handling/SKILL.md): phân loại lỗi ở data layer, vùng tải lỗi và lỗi mutation.
- [studio-queries](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/.agents/skills/studio-queries/SKILL.md): tách fetch/mutation, cancellation và cập nhật dữ liệu sau ghi.
- [studio-e2e-tests](https://github.com/supabase/supabase/blob/9e3471dcbb54e0dbf4661dd0738c555c44733380/.agents/skills/studio-e2e-tests/SKILL.md): selector có tên, waiter trước thao tác và tránh race.

Lưu ý phiên bản: bảng kích thước ở skill entrypoint và tài liệu Layout không hoàn toàn trùng tên. Bản Angular giữ nguyên tắc chọn rộng theo nội dung; không đóng đinh prop `large` của một ví dụ React.
