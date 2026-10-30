---
name: angular-app
description: "Build or refactor Angular screens with typed forms, scoped API data, reactive state and accessible interactions. Use for Angular frontend work and migration from UniAssets vanilla JavaScript."
---

# Angular — rút gọn

## Cấu trúc

- Đọc phiên bản Angular, TypeScript, test runner và lint config. Dùng API có trong phiên bản dự án; không khóa Angular 18 theo rule cũ hoặc sao chép ví dụ CSV chưa biên dịch.
- Với code mới trên Angular hỗ trợ các API này: ưu tiên standalone component, functional guard/interceptor, signal cho state cục bộ, `computed` cho dữ liệu dẫn xuất, `@if`/`@for` và `track` bằng ID ổn định.
- Tổ chức theo feature; tách page điều phối, component trình bày và API service. Dùng shared service cho state chung; chỉ thêm store khi nhu cầu state thực sự phức tạp.
- Lazy-load các feature lớn; không bắt buộc SSR cho ứng dụng quản trị sau đăng nhập. Dùng component library đang có; không cài nhiều bộ UI để giải quyết cùng vấn đề.

## Dữ liệu, quyền và form

- UniAssets đã chọn JWT/OIDC Code + PKCE. Dùng OIDC client chuẩn; token giữ trong bộ nhớ, interceptor chỉ gửi Bearer tới API allowlist, refresh đồng thời dùng một luồng chung. Khi reload thực hiện lại flow đăng nhập qua phiên OIDC, không lưu token dài hạn vào localStorage/sessionStorage. Xem [kế hoạch triển khai](../../03-ke-hoach-trien-khai.md) để giữ frontend và backend thống nhất.
- Khai báo DTO/request/response có kiểu; contract API/OpenAPI là nguồn thống nhất. URL backend đến từ cấu hình môi trường; frontend không chứa secret.
- Dùng HttpClient; gom auth và xử lý ProblemDetails vào interceptor. Không tự động retry POST/PATCH xác nhận nghiệp vụ.
- Dùng RxJS cho HTTP/event stream, signals cho state hiển thị. Với tìm kiếm/filter thay đổi nhanh, debounce phù hợp và `switchMap` để phản hồi cũ không ghi đè kết quả mới.
- Dọn subscription bằng async pipe, `toSignal` hoặc `takeUntilDestroyed` khi được hỗ trợ; không tạo nhiều bản sao state phải đồng bộ thủ công.
- Phân biệt loading, empty, error, ready. Khi mất quyền hoặc lỗi kết nối, khóa thao tác ghi/xuất và không trình bày số liệu cũ như dữ liệu mới.
- Tải lại dữ liệu sau ghi thành công; không giả lập thành công bằng state local. Xóa cache/state theo tài khoản khi logout.
- Permission service hỗ trợ quyền theo hành động/đơn vị; route guard bảo vệ điều hướng. Không suy ra quyền từ tên role đầu tiên; server vẫn là nơi quyết định cuối cùng.
- Dùng typed reactive forms cho form nghiệp vụ; validator trường và liên trường; giữ dữ liệu nhập khi lỗi. Map lỗi server tới trường hoặc thông báo có cách khắc phục.
- Tách phân công, cập nhật tiến độ và xác nhận thành thao tác rõ ràng. Khóa nút khi đang gửi, nhưng dùng xử lý concurrency/idempotency tại server để chống gửi trùng.
- Gửi phiên bản bản ghi khi API hỗ trợ; với 409, giải thích dữ liệu đã đổi và cung cấp tải lại/đối chiếu, không ghi đè âm thầm.

## Hiển thị và hiệu năng

- Dùng template binding, tránh dựng UI nghiệp vụ bằng `innerHTML` hoặc bypass sanitizer. Nội dung người dùng hiển thị như text.
- OnPush khi phù hợp với cách cập nhật state; không mutate input ngầm. Phân trang/lọc/sắp xếp ở API cho dữ liệu lớn.
- Lưu filter, sort và page trong query params khi hữu ích; nút Back giữ ngữ cảnh. Không polling toàn bộ API mỗi giây; chọn refresh/health check theo nhu cầu đã thống nhất.
- Nhãn form hiển thị, lỗi gắn với input, focus rõ, modal giữ và trả focus. Bảng có header/sort semantics; trạng thái có chữ ngoài màu.
- Dùng locale tiếng Việt cho ngày/tiền; date-only không chuyển qua UTC làm lệch ngày. Đồng nhất design token với giao diện đã chọn.

## Xác minh

- Component/form test cho hành vi có rủi ro; HTTP test cho lỗi và phản hồi đến sai thứ tự; routing test cho guard/deep link.
- Playwright kiểm tra đăng nhập, phân quyền hiển thị, gửi form lỗi, bàn giao/kiểm kê và mất kết nối. Dùng role/label/test ID; tận dụng auto-wait thay vì sleep cố định.
- Kiểm tra responsive và bàn phím trên trang đã render; chạy build, type check và test runner của dự án. E2E mock chỉ xác minh UI; luồng quyền/transaction phải có test API thật.
