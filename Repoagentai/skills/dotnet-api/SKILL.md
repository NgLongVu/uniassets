---
name: dotnet-api
description: "Build or review ASP.NET Core APIs for UniAssets using policy authorization, scoped application services, EF Core and consistent errors. Apply to C# backend work, not Angular-only changes."
---

# ASP.NET Core API — rút gọn

## Thiết kế và triển khai

- Kiểm tra solution, target framework, package và quy ước hiện có trước khi sửa. Với backend mới, chọn phiên bản tương thích còn hỗ trợ; không tự áp ABP từ nguồn tham khảo.
- Chia theo module: tài khoản, cơ cấu, tài sản, bàn giao, sửa chữa, kiểm kê, báo cáo. Controller/endpoint nhận DTO; application service điều phối; domain giữ điều kiện nghiệp vụ; infrastructure truy cập DB/cache/file.
- Dùng DI, nullable reference types, async I/O và truyền `CancellationToken`. Không chặn async bằng `.Result`/`.Wait()`; không dùng cùng `DbContext` cho các truy vấn song song.
- DTO đầu vào chỉ chứa trường được sửa; không bind trực tiếp entity hoặc tin `actorId`, role, quyền, giá trị chi phí tổng hợp từ client.
- Kiểm tra kiểu, enum, độ dài, giá trị tiền, ngày và quan hệ dữ liệu. Trả ProblemDetails nhất quán: 400 đầu vào sai, 401 chưa đăng nhập, 403 thiếu quyền, 404 không thấy/ẩn bản ghi ngoài phạm vi, 409 xung đột, 503 phụ thuộc không sẵn sàng.

## Xác thực và phân quyền

- Quyết định UniAssets đã chốt: RESTful API + JWT Bearer, OAuth2/OIDC Authorization Code + PKCE; dùng access token ngắn hạn, refresh rotation/reuse detection và kiểm tra phiên/quyền hiện hành. Đọc mục xác thực trong [kế hoạch triển khai](../../03-ke-hoach-trien-khai.md) trước khi code; không quay lại chọn cookie làm auth cho API nghiệp vụ nếu chưa có yêu cầu đổi.
- Dùng cơ chế xác thực chuẩn ASP.NET Core/Identity hoặc nhà cung cấp đã chọn. Dùng password hasher của framework; không tự viết thuật toán, lưu mật khẩu thuần hoặc trả hash qua API.
- Với Angular cùng origin, cookie HttpOnly + Secure trên HTTPS và CSRF/antiforgery là phương án phù hợp. Nếu chọn bearer, quy định rõ hết hạn, refresh và thu hồi; không mặc định lưu token dài hạn trong localStorage.
- Kiểm tra quyền hành động và phạm vi trên bản ghi, thêm ownership/assignment khi cần. Route guard và ẩn nút chỉ hỗ trợ giao diện.
- Tính phạm vi từ từng lần cấp vai trò; không dùng vai trò đầu tiên hoặc kết hợp mọi role với mọi đơn vị. Không dùng quyền đọc để cho phép sửa.
- Tách sửa thông tin, khóa, đặt lại mật khẩu, cấp vai trò. Chặn manager tác động bảo mật lên admin. Kiểm tra admin cuối cùng trong transaction.
- Khóa tài khoản/đặt lại mật khẩu phải làm phiên cũ mất hiệu lực theo chính sách đã chọn; thay đổi quyền phải có hiệu lực ở yêu cầu tiếp theo, kể cả khi có cache.
- Không log mật khẩu/token; CORS dùng allowlist theo môi trường, không mở credentials cho origin bất kỳ.

## Lưu dữ liệu và quan sát lỗi

- Một transaction cho thay đổi nghiệp vụ liên quan: phiếu, tài sản, lịch sử, audit thành công. Đọc lại điều kiện trong transaction; dùng optimistic concurrency hoặc row lock khi cần.
- Audit lưu actor từ phiên, đối tượng, thay đổi và thời gian; không báo thành công nếu giao dịch rollback. Tách log lỗi vận hành khỏi lịch sử thành công.
- Dùng truy vấn tham số hóa/EF LINQ; lọc quyền trước phân trang và thống kê. Project DTO, tránh N+1, không tải toàn bảng để lọc tại C#.
- Rate limit đăng nhập và upload; giới hạn request/file, kiểm tra chữ ký ảnh, tên lưu do server tạo, quyền đọc ảnh theo đối tượng.
- Không tự retry thao tác ghi thiếu tính idempotent. Client không được nhận stack trace hay chuỗi kết nối.

## Xác minh

- Unit test cho chuyển trạng thái và quyết định quyền; integration test API với SQL Server thật hoặc DB test cô lập.
- Kiểm tra gọi trực tiếp API ngoài quyền, tài khoản nhiều vai trò, phiên bị thu hồi, rollback và cập nhật đồng thời. Mock không chứng minh được khóa/constraint SQL Server.
- Chạy build và test phù hợp. Báo rõ phần nào chưa chạy vì thiếu dịch vụ; không gọi kiểm tra cú pháp là kiểm thử nghiệp vụ.
