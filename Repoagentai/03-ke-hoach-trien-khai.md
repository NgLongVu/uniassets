# Kế hoạch và quyết định kiến trúc hiện hành

Stack do người dùng chọn: .NET 10 / Angular 22 / SQL Server / Redis. [Chạy dự án](../docs/Phat_trien_dotnet.md), [SQL Server](../docs/SQL_Server_dotnet.md). Kế hoạch giai đoạn trước có thể tra cứu trong lịch sử Git.

## Xác thực

RESTful API + JWT Bearer, OAuth2/OIDC Authorization Code + PKCE. Angular là public client, không client secret. Access token ngắn hạn, refresh rotation/reuse detection, kiểm tra token/session và quyền hiện hành trên mỗi request. Token chỉ giữ trong bộ nhớ trình duyệt; không lưu token dài hạn vào localStorage/sessionStorage. Cookie Identity HttpOnly phục vụ phiên đăng nhập OIDC, không thay bearer trên API nghiệp vụ. Production bắt buộc HTTPS, certificate/secret bên ngoài Git.

## Nguồn dữ liệu

SQL Server là nguồn chuẩn cho tài khoản, quyền, tài sản, phiếu, kiểm kê và audit. Redis chỉ cache truy vấn đọc có phân quyền; lỗi Redis fallback DB, không cấp thêm quyền. Chỉ giữ backup nguồn chuyển đổi; không còn hỗ trợ PostgreSQL trong ứng dụng và không dual-write. Migration SQL Server tách riêng. DB test `uniassets_test_<GUID>` và Redis test cô lập, không dùng DB thật.

## Nghiệp vụ

Phân quyền role + unit + all/self/subtree, kiểm tra trên backend; scope đọc không trở thành scope ghi. Đổi vị trí/đơn vị tài sản qua bàn giao; phiếu pending duy nhất trên mỗi tài sản. Sửa chữa có phân công và trạng thái kết thúc rõ ràng. Kiểm kê lưu snapshot, chặn đợt chồng lấn, giữ minh chứng khi đồng bộ, chốt chỉ khi đủ kết quả và khớp hiện trạng. Tài sản có lịch sử chuyển sang ngừng sử dụng thay vì xóa.

Hồ sơ công khai giữ giá trị gốc và provenance, không tự trở thành tài sản nghiệp vụ. Tiếp nhận cần người có quyền đọc nguồn và tạo tài sản tại đơn vị đích, xác nhận một tài sản đã đối soát, nhập thông tin quản lý và audit.

## Triển khai

Code hiện hành: `src/`, `web/`, `tests/`, `tools/`, `deploy/`. Code Node.js cũ đã gỡ khỏi cây mã nguồn; tra cứu lịch sử Git khi cần. Entry point gốc npm chạy bản hiện hành. Dùng các skill nghiệp vụ, dotnet-api, angular-app, sqlserver-data và redis-cache theo phần thay đổi. Khi hoàn thành chức năng: review logic, kiểm thử phù hợp và commit tiếng Việt theo hai luật đầu thư mục Repoagentai.

Chưa triển khai production; LocalDB chỉ phục vụ máy hiện tại. Chọn SQL Server production, secret/certificate, backup và giám sát theo môi trường trước khi công bố.
