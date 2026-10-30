# Xuất báo cáo Excel và CSV

## Cập nhật ứng dụng

Trong terminal Antigravity tại thư mục dự án, dừng backend cũ bằng `Ctrl+C`, rồi chạy:

```powershell
npm install
npm start
```

Mở `http://localhost:4173` và nhấn `Ctrl+F5`. Thay đổi xuất báo cáo không cần migration SQL mới. Giữ kết nối SQL Server và điều kiện SSMS hiện tại của dự án.

## Sử dụng

Trong **Thống kê & báo cáo**, áp dụng từ khóa và các bộ lọc đơn vị, phòng, trạng thái. Nhập từ khóa xong bấm **Tìm kiếm** hoặc Enter. Chọn **Excel (.xlsx)**, rồi bấm **Xuất tài sản** hoặc **Xuất sửa chữa**.

Excel là lựa chọn mặc định. Các nút xuất tại Tổng quan và Thiết bị & tài sản cũng tạo Excel. Báo cáo lấy toàn bộ dữ liệu phù hợp bộ lọc từ backend, không chỉ trang đang xem. Backend truy vấn mới SQL Server và kiểm tra `reports.export`, phạm vi đơn vị; trưởng khoa xuất trong khoa và các đơn vị trực thuộc được cấp. Báo cáo sửa chữa dùng cùng bộ lọc tài sản hiện tại, gồm các yêu cầu gắn với thiết bị phù hợp, giữ quy tắc hiện có của dự án.

Khi không có bản ghi phù hợp, ứng dụng thông báo **Chưa có dữ liệu phù hợp với bộ lọc và phạm vi quyền để xuất báo cáo**, không tải tệp trống. Khi truy vấn SQL thất bại, không tạo tệp thay thế và hiển thị lỗi cơ sở dữ liệu.

## Nội dung tệp

- Excel `.xlsx` thật do ExcelJS tạo, không đổi đuôi CSV/HTML. Tiêu đề, thời điểm UTC+7, người xuất, bộ lọc, phạm vi và tổng hợp nằm trên đầu bảng.
- Font Arial, hàng tiêu đề đậm nền xanh, đường viền và màu dòng xen kẽ. Cột tự chọn độ rộng có giới hạn, nội dung dài xuống dòng. Hàng tiêu đề bảng là dòng 7, được cố định cùng hai cột đầu; bộ lọc cột bao trùm dữ liệu chi tiết.
- Có số thứ tự, tổng số thiết bị/yêu cầu và tổng giá trị/chi phí. Hàng tổng cuối bảng dùng SUM với kết quả được lưu sẵn khi tải xuống.
- Mã và văn bản lưu bằng ô chuỗi, không mất số 0 đầu. Giá tiền lưu bằng ô số, định dạng phân cách hàng nghìn, hai chữ số thập phân và VNĐ. Ngày lưu bằng giá trị ngày Excel, hiển thị `dd/MM/yyyy`. Trống để trống. Văn bản bắt đầu bằng dấu công thức vẫn là văn bản, không được ghi thành công thức Excel.
- A4 ngang, vừa một trang theo chiều rộng, nhiều trang theo chiều cao khi cần. Hàng tiêu đề bảng lặp lại khi in, có số trang.

Chọn **CSV UTF-8 (.csv)** khi cần trao đổi dữ liệu dạng văn bản. API và tệp tải từ trình duyệt đều giữ UTF-8 BOM; trường chứa dấu phẩy, ngoặc kép hoặc xuống dòng được đặt trong ngoặc kép và escape đúng. CSV không lưu font, độ rộng, kiểu ô hay trang in; dùng XLSX để Excel giữ mã số 0 đầu và bố cục. Chuỗi có khả năng trở thành công thức CSV được thêm dấu nháy đơn an toàn.

## API và kiểm thử

`GET /api/reports/export-assets?format=xlsx` và `GET /api/reports/export-tickets?format=xlsx` trả MIME OpenXML, đuôi `.xlsx`. Dùng `format=csv` để lấy CSV; không truyền format vẫn giữ CSV nhằm tương thích API cũ. Các tham số `search`, `unitFilter`, `roomFilter`, `statusFilter` giống thống kê. Format không hỗ trợ trả 400; thiếu quyền 403, hết phiên 401, không có dữ liệu 422 `NO_REPORT_DATA`, lỗi SQL 503. Không chấp nhận phân trang làm giới hạn số dòng xuất.

```powershell
npm run check
npm run test:reports
npm test
```

Kiểm thử báo cáo tạo dữ liệu riêng trong SQL Server thật rồi dọn sạch: tên tiếng Việt dài, dấu ngoặc kép/xuống dòng, mã bắt đầu 000, giá tiền có phần thập phân, ngày và chuỗi giống công thức. Kiểm tra hai báo cáo, ZIP/OpenXML, kiểu ô, tổng cộng, số dòng, freeze/filter/print, lọc nhiều điều kiện, quyền trưởng khoa và ngoài phạm vi, không dữ liệu và CSV BOM. Kiểm thử trình duyệt kiểm tra tệp XLSX/CSV tải xuống thực tế, không xuất khi SQL lỗi và thông báo không có dữ liệu.

Sau `npm run test:reports`, có thể xác minh thêm bằng Microsoft Excel đã cài trên Windows:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File backend/tests/verify-report-excel.ps1
```

Lệnh mở riêng Excel ẩn, chỉ đọc hai tệp kiểm thử trong `.preview`, kiểm tra `.xlsx` không RepairMode, mã số 0, Arial, bộ lọc, A4 ngang và lặp tiêu đề; xuất PDF để kiểm tra trang in, rồi đóng phiên Excel do lệnh tạo. Không sửa sổ Excel người dùng đang mở. Hai tệp đã được xác minh bằng Microsoft Excel trong đợt sửa này; bản in PDF đã được kiểm tra trực quan.

Ứng dụng không cần Microsoft Excel trên máy chủ để tạo tệp. `exceljs` dùng bản vá UUID qua npm overrides; cần giữ `package-lock.json` và chạy npm install sau khi cập nhật mã.
