---
name: admin-ui-ux
description: "Design or review accessible UniAssets administration screens, dashboards, tables, forms and responsive workflows. Apply to visible UI and interaction changes, not pure API or database work."
---

# UI/UX quản trị — rút gọn từ UI/UX Pro Max

## Quy trình thiết kế

- Xác định tác vụ, vai trò và dữ liệu trước trang trí. Với màn hình mới, chốt một hệ token chung cho màu, chữ, spacing, trạng thái, focus, bảng và form; giữ thiết kế hiện có nếu người dùng chưa yêu cầu thay đổi.
- Đọc design system hiện có nếu có; chỉ thêm biến thể cần cho tác vụ. Chọn phong cách quản trị rõ ràng, đọc được dữ liệu dài và tiếng Việt; không áp hiệu ứng landing page vào bảng nghiệp vụ.
- Bộ rút gọn này không chứa search.py/CSV. Dùng hướng dẫn dưới đây trực tiếp; không gọi công cụ upstream hoặc tuyên bố đã tìm được palette khi chưa thực hiện tìm kiếm.

## Tiếp cận và tương tác

- Text thông thường có tương phản tối thiểu 4.5:1; chữ lớn 3:1. Focus và thành phần điều khiển dễ thấy; kiểm tra cả nền và trạng thái thực tế.
- Toàn bộ luồng dùng được bằng bàn phím; thứ tự focus hợp lý, modal giữ/khôi phục focus, Escape đóng khi phù hợp. Icon button có tên truy cập; ảnh minh chứng có mô tả hữu ích.
- Mục tiêu thiết kế vùng chạm khoảng 44×44 CSS px khi khả thi; giữ khoảng cách để tránh bấm nhầm. Đây là mục tiêu tiện dụng của bộ hướng dẫn, không gọi là ngưỡng WCAG bắt buộc cho mọi control.
- Trạng thái thiết bị/phiếu có nhãn chữ ngoài màu; thông báo cập nhật dùng live region phù hợp, không tự cướp focus.
- Không dựa vào hover; nội dung tooltip quan trọng cũng truy cập bằng focus. Dùng SVG từ một bộ icon thống nhất.

## Bảng, form và phản hồi

- Hiển thị đơn vị quản lý, phòng và tình trạng thành các trường riêng. Cột mã, số tiền và ngày dễ quét; nhãn dài xuống dòng hoặc có cách xem đầy đủ.
- Bộ lọc có nhãn, nút xóa lọc và tổng số theo scope. Chọn hàng/đổi trang không làm người dùng hiểu nhầm phạm vi thao tác hàng loạt.
- Form có label hiển thị, gợi ý và lỗi tại trường; sau submit lỗi, focus summary hoặc trường sai đầu tiên. Giữ dữ liệu nhập và hướng khắc phục.
- Phân biệt loading, empty, lỗi tải và không có quyền. Không hiện số 0 như dữ liệu thật khi API thất bại; nút thử lại phải gọi lại API.
- Xác nhận thao tác khó đảo ngược nêu rõ tài sản/phiếu và tác động. Chốt kiểm kê hiển thị số đã kiểm, chênh lệch và lý do chưa được chốt; trạng thái khóa phải dễ nhận biết.
- Upload ảnh hiển thị tiến trình, lỗi loại/kích thước, preview, xóa và lịch sử theo quyền. Không gửi ảnh thành công giả trước khi server xác nhận.
- Thiết kế cách xử lý 409: cho biết người khác đã cập nhật, cho phép tải lại/đối chiếu. Không chỉ báo lỗi chung rồi mất dữ liệu người dùng vừa nhập.

## Responsive và chất lượng hình ảnh

- Giữ nội dung chính dùng được ở mobile/tablet/desktop, kiểm tra khoảng 375/768/1280 px. Trang không tràn ngang; bảng rộng có vùng cuộn rõ hoặc chế độ chi tiết phù hợp.
- Dùng CSS custom properties, scale spacing nhất quán, font hỗ trợ đầy đủ tiếng Việt và locale vi-VN. Không thêm thư viện UI chỉ để thay vài style.
- Animation ngắn, có mục đích và tôn trọng `prefers-reduced-motion`; không để animation quyết định thành công nghiệp vụ. Ảnh khai báo kích thước và lazy-load khi phù hợp.
- Chart có đơn vị, chú giải, dữ liệu dạng bảng/tóm tắt; không truyền ý nghĩa chỉ bằng màu. Lỗi tải chart phải có thông báo.

## Xác minh trước bàn giao

- Render và xem trang thật ở kích thước đại diện; kiểm tra bàn phím, modal, tên dài, dữ liệu rỗng/lớn, lỗi API và trạng thái thiếu quyền.
- Kiểm tra tương phản bằng công cụ khi thay màu. Playwright dùng selector role/label và auto-wait cho luồng quan trọng; không coi ảnh mockup là bằng chứng UI đã hoạt động.
