---
name: supabase-studio-ui
description: "Design or refactor UniAssets administration UI using adapted Supabase Studio patterns for page layouts, data tables, forms, side panels, navigation and error states in Angular. Use for the UI redesign or a Studio-style workflow, alongside angular-app and admin-ui-ux."
license: Apache-2.0
---

# Supabase Studio UI — rút gọn cho UniAssets

**Bản đã chỉnh sửa:** ngày 30/10/2026, chọn lọc và diễn giải từ skill/tài liệu của `supabase/supabase`, chuyển hướng dẫn React sang Angular. Đây là bản chuyển thể cho dự án, không phải skill chính thức do Supabase phát hành cho Angular. Nguồn và giấy phép: [SOURCES.md](../../SOURCES.md#supabasesupabase), [Apache-2.0](../../licenses/supabase-Apache-2.0.txt).

## Cách áp dụng

- Đọc trang/component và luồng API hiện có trước khi sửa. Xác định tác vụ chính, dữ liệu cần nhận diện, hành động tiếp theo và quyền tương ứng.
- Dùng cùng `angular-app` và `admin-ui-ux`; khi thay luồng nghiệp vụ, đối chiếu `uniassets-domain`. Skill này bổ sung cách bố trí màn hình, không thay quy tắc quyền/trạng thái.
- Xem [ánh xạ Angular và phạm vi tham khảo](references/angular-mapping.md) khi cần chọn component hoặc đối chiếu nguồn. Đọc docs/demo upstream được liên kết tại đó nếu cần ví dụ chi tiết; các thư mục `apps/studio` và `ui-patterns` không nằm trong dự án này.
- Tiếp tục dùng Angular, Angular Material, SCSS, .NET API và SQL Server hiện có. Tham khảo Supabase Studio không kéo theo cài React, Next.js, Tailwind, Shadcn, Supabase Auth hoặc chuyển DB lên Supabase.

## Bố cục và điều hướng

- Tách khung ứng dụng khỏi nội dung feature. Dùng một hệ breadcrumb, tiêu đề, toolbar, section và khoảng cách thống nhất; không lặp khối tiêu đề lớn trên mọi panel.
- Chọn chiều rộng theo nội dung: form cấu hình gọn; danh sách/chi tiết vừa đủ đọc; bảng nhiều cột dùng vùng rộng. Các tên prop kích thước trong React upstream không phải API Angular.
- Trang có tìm kiếm/bộ lọc: đặt chúng bên trái toolbar, hành động tạo mới bên phải cùng hàng. Khi hẹp, xếp lại theo thứ tự đọc và giữ nút chính dễ tìm.
- Sidebar nhóm theo nghiệp vụ UniAssets là điều chỉnh của dự án theo kế hoạch UI đã thống nhất. Tab/liên kết giữa các chế độ xem phải đổi URL; giữ filter/page/sort có ích trong query params để Back khôi phục ngữ cảnh.
- Dùng tên tài sản, đơn vị, phòng và người phụ trách để người dùng nhận diện; hiển thị mã như thông tin phụ khi thích hợp. Không đưa UUID, quyền kỹ thuật hoặc chi tiết triển khai ra tác vụ thông thường.

## Bảng dữ liệu

- Chọn bảng ngữ nghĩa cho dữ liệu tĩnh; bảng có bộ lọc/phân trang cho danh sách nghiệp vụ. Chỉ thêm grid hoặc virtualization khi có nhu cầu chỉnh ô, đổi rộng cột hay số lượng dòng đã đo được.
- Ưu tiên cột định danh, vị trí/đơn vị, trạng thái và tác vụ tiếp theo. Tiền căn phải, ngày định dạng tiếng Việt; trạng thái có chữ ngoài màu.
- Giữ thao tác thường dùng rõ ràng; tác vụ phụ trong menu có tên truy cập. Click dòng có thể mở chi tiết, nhưng vẫn có liên kết/nút dùng được bằng bàn phím; không biến toàn bộ dòng thành cách truy cập duy nhất.
- Filter/sort/page/count nằm ở API khi dữ liệu lớn. Không giả có lọc/sắp xếp toàn bộ bằng cách chỉ xử lý trang đang hiển thị.
- Phân biệt chưa có dữ liệu với tìm kiếm không ra kết quả. Trường hợp sau giữ toolbar/cấu trúc bảng và có xóa lọc; trường hợp đầu có bước bắt đầu phù hợp với quyền.

## Form và panel chi tiết

- Form độc lập hoặc cấu hình dài: trang/section riêng. Xem/sửa một dòng mà cần giữ ngữ cảnh danh sách: panel bên cạnh; nhiệm vụ ngắn hoặc xác nhận: dialog.
- Panel có tiêu đề nhận diện bản ghi, các nhóm trường và vùng Lưu/Hủy nhất quán. Form rộng có thể chia vùng nhãn và điều khiển; panel hẹp/mobile xếp dọc.
- Dùng typed reactive forms. Nhãn luôn rõ, lỗi gắn trường, mô tả chỉ khi giúp nhập đúng; chưa đổi dữ liệu hoặc form không hợp lệ thì không bật Lưu. Khi gửi, thể hiện trạng thái đang xử lý và chặn gửi trùng.
- Nếu nút submit ở ngoài form, liên kết bằng thuộc tính `form` tới ID ổn định. Form không có directive xử lý submit phải chặn submit native để tránh tải lại trang và mất phiên trong bộ nhớ.
- Với form có thay đổi chưa lưu, nút Hủy, nút đóng, Escape và backdrop đi qua cùng một luồng xác nhận bỏ thay đổi. Đóng form sạch ngay; form bẩn cho chọn tiếp tục sửa hoặc bỏ thay đổi. Nếu route thay đổi, dùng navigation guard thích hợp, không giả close guard của dialog bảo vệ được mọi điều hướng.
- Panel/modal quản lý focus, giữ bàn phím trong vùng modal khi cần và trả focus về dòng/nút mở sau khi đóng. Thao tác xóa/chốt xác nhận đúng đối tượng và hậu quả.

## Dữ liệu và phản hồi

- Tách trạng thái tải ban đầu, tải lại, sẵn sàng, rỗng và lỗi. Không hiện số 0/dòng rỗng như kết quả thật khi request chưa xong hoặc thất bại.
- Lỗi tải chặn riêng vùng dữ liệu phụ thuộc và có Thử lại. Lỗi lưu giữ form/nội dung nhập để sửa; lỗi chốt do chênh lệch không được làm biến mất phần kiểm kê cần xử lý.
- Phân loại `ProblemDetails`/HTTP status ở service/interceptor; component nhận lỗi có kiểu, không rải regex hoặc suy diễn quyền từ chuỗi thông báo. Với 409, nêu dữ liệu đã đổi và cung cấp tải lại/đối chiếu.
- Mutation thành công cập nhật/tải lại đúng danh sách, chi tiết và tổng hợp liên quan; chỉ đóng form sau khi server xác nhận. Lỗi ghi dùng thông báo ngắn, có thêm lỗi tại trường/vùng thao tác khi cần, tránh lặp cả toast lẫn alert cùng nội dung.
- Hủy truy vấn cũ khi filter đổi bằng cơ chế Angular/RxJS phù hợp; không để phản hồi cũ ghi đè lựa chọn mới. Nếu có cache, khóa gồm scope và filter; không bê query key hoặc React hook upstream vào Angular.

## Kiểm tra khi thay UI

- Dùng dữ liệu hiện có để xem tên dài, nhiều trạng thái, trạng thái rỗng và chênh lệch. Test có ghi dùng DB test riêng, không đặt lại bộ dữ liệu người dùng đang thử.
- Kiểm tra desktop và mobile, bàn phím, lỗi tải/lưu, bỏ thay đổi chưa lưu, giữ bộ lọc khi Back và quyền thao tác. Giao diện không thay thế kiểm tra quyền backend.
- Với Playwright, ưu tiên role/label có tên, scope tới dòng/panel đúng đối tượng. Đăng ký chờ response/download trước khi bấm; chờ trạng thái cụ thể thay vì sleep hoặc `networkidle`.
- Khi đổi chữ hiển thị, rà selector trong `web/tests` và các test liên quan. Chạy kiểm tra phù hợp với thay đổi theo luật review của Repoagentai.
