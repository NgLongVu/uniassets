# Ảnh minh chứng kiểm kê

## Cài đặt và khởi động

Trong terminal tại thư mục dự án, dừng backend cũ bằng `Ctrl+C`, rồi chạy:

```powershell
npm install
npm run db:migrate
npm start
```

Mở `http://localhost:4173` và nhấn `Ctrl+F5`. Lệnh migration dùng cấu hình SQL Server của backend trong `.env`, Windows Authentication và database `UniAssets`. Không đưa cấu hình SQL vào frontend. Khi chạy chế độ `REQUIRE_SSMS_CONNECTION=true` hiện tại của dự án, cần Connect Object Explorer trong SSMS như trước.

Migration có thể chạy lại: `database/sqlserver/04_inventory_attachments.sql` chỉ bổ sung cấu trúc, không xóa dữ liệu hiện có. Có thể mở tệp này trong SSMS, kết nối `DESKTOP-RT1K5NV\SQLEXPRESS` bằng Windows Authentication rồi Execute thay cho `npm run db:migrate`. Khởi động lại backend sau migration. Backend kiểm tra bảng/cột cần thiết khi khởi động; không tự chuyển sang dữ liệu giả khi SQL Server lỗi.

## Sử dụng

Mở **Kiểm kê tài sản → Ghi nhận kiểm kê thực tế**. Mỗi dòng thiết bị có ô **Mô tả minh chứng / số biên bản** và khu vực ảnh riêng.

- **Chọn ảnh** hỗ trợ chọn nhiều tệp JPG/JPEG, PNG, WEBP; tối đa 5 ảnh đang đính kèm mỗi thiết bị, mỗi ảnh tối đa 5 MB.
- **Chụp ảnh** mở camera trình duyệt nếu được hỗ trợ/cấp quyền; trên điện thoại dùng đầu vào chụp ảnh của thiết bị. Nếu không mở được camera, vẫn dùng Chọn ảnh. Camera trình duyệt cần localhost hoặc HTTPS và quyền camera.
- Ảnh có trạng thái chờ/đang tải/lỗi. Chỉ chuyển sang ảnh đã lưu khi backend xác nhận ghi SQL và lưu tệp thành công. Chờ tải/gỡ hoàn tất trước khi lưu kết quả. Nếu có ảnh lỗi, chọn lại hoặc bấm **Bỏ ảnh lỗi**.
- Bấm ảnh thu nhỏ để xem ảnh gốc. **Gỡ ảnh** chỉ có hiệu lực sau khi backend xác nhận; ảnh gỡ được chuyển vào lịch sử và không còn chiếm giới hạn 5 ảnh hiện hành.
- Ảnh được lưu ngay khi tải lên, độc lập với nút lưu kết quả văn bản. Đóng phiếu không hủy ảnh đã lưu thành công. Mở lại phiếu sẽ tải ảnh từ API.
- Phiếu đã chốt chỉ cho xem. Người chỉ có quyền xem không được thêm/gỡ ảnh. Backend kiểm tra cả quyền thao tác, phạm vi đơn vị của phiếu và của dòng thiết bị.

Ảnh chỉ bổ sung minh chứng. Vẫn phải nhập mô tả/biên bản, ghi chú và đối chiếu mã thiết bị, phòng, tình trạng; ảnh không tự xác nhận kết quả hoặc cho phép chốt khi còn chênh lệch.

## Lưu trữ và truy vết

Tệp gốc được giữ nguyên trong `backend/storage/inventory-attachments`. Có thể đặt `INVENTORY_ATTACHMENT_DIR` ở backend để dùng thư mục khác; tài khoản Windows chạy Node cần quyền đọc/ghi. Sao lưu thư mục này cùng SQL Server. Khi chuyển máy, cần chuyển cả tệp và metadata SQL, giữ cấu hình thư mục tương ứng.

`InventoryAttachments` liên kết khóa ngoại tới `InventoryItems`, lưu tên gốc, tên UUID dùng trên đĩa, loại nội dung, dung lượng, SHA-256, người/thời điểm tải lên và người/thời điểm gỡ. Chỉ mục lọc cùng vị trí 1–5 chặn vượt số lượng ngay trong SQL. `InventoryItems.is_active` giữ dòng lịch sử khi đối chiếu lại danh sách, tránh mất liên kết ảnh.

Gỡ ảnh là gỡ khỏi danh sách hiện hành, không xóa vật lý: bản gốc và lịch sử `InventoryAudits`/`AuditLogs` được giữ để truy vết. Không tự dọn các tệp này trên đĩa. Phiếu có ảnh/lịch sử không được xóa bằng thao tác xóa phiếu thông thường. Khi tải lên gặp kết quả COMMIT không xác định, backend giữ tệp để không làm mất minh chứng có thể đã ghi; kiểm tra SQL và nhật ký trước khi dọn tệp mồ côi thủ công.

Backend kiểm tra chữ ký, đuôi, MIME và giải mã toàn bộ nội dung bằng Sharp; giới hạn 50 triệu điểm ảnh và không nhận ảnh động. Không lưu base64 vào ô mô tả. Đường dẫn lưu trữ do backend tạo; thư mục tệp không được phục vụ công khai. Mỗi lần xem ảnh/thumbnail đều kiểm tra phiên, quyền/phạm vi và SHA-256.

## API

Đường dẫn gốc: `/api/inventories/:inventoryId/items/:itemId/attachments`.

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | Đường dẫn gốc | Danh sách metadata, gồm trạng thái đã gỡ |
| POST | Đường dẫn gốc | Tải một ảnh bằng body nhị phân, `Content-Type` đúng loại ảnh và `X-File-Name` là tên gốc đã `encodeURIComponent` |
| GET | `/:attachmentId/content` | Ảnh gốc; thêm `?thumbnail=1` để xem ảnh thu nhỏ |
| DELETE | `/:attachmentId` | Gỡ ảnh, giữ tệp và lịch sử |

API yêu cầu đăng nhập. Xem cần `inventories.read`; tải lên/gỡ cần `inventories.update` và phiếu chưa chốt, dòng đang hoạt động. Mỗi lần tải một tệp; nhiều tệp được frontend xếp hàng. Upload lỗi không được coi là đã lưu thành công. Mất SQL hiển thị trạng thái lỗi dữ liệu chung và khóa thao tác như các chức năng khác.

## Kiểm thử

```powershell
npm run check
npm run test:attachments
npm test
```

`test:attachments` dùng SQL Server thật, tạo riêng tài khoản/đơn vị/phòng/thiết bị/phiếu và thư mục ảnh kiểm thử rồi dọn chúng. Cần Windows Authentication có quyền tạo/sửa dữ liệu trong UniAssets. Bộ kiểm thử ảnh tắt điều kiện UI SSMS trong tiến trình kiểm thử để kiểm tra riêng nghiệp vụ; cấu hình ứng dụng không thay đổi. Kiểm thử SSMS riêng vẫn nằm trong `npm test`.

Kiểm thử ảnh bao gồm lưu/mở lại, đúng dòng thiết bị, tải đồng thời vượt giới hạn, giải mã/tệp giả MIME, dung lượng, lỗi ghi đĩa, quyền khác phạm vi, xem ảnh gốc/thumbnail, gỡ có lịch sử, đồng bộ lại danh sách và cạnh tranh tải ảnh với chốt phiếu. Trình duyệt kiểm tra trạng thái tải/lỗi, nhiều ảnh, xem lớn, gỡ, camera thử nghiệm, camera không có quyền và đầu vào capture trên kích thước điện thoại. Camera điện thoại vật lý cần kiểm tra thêm trên thiết bị thực tế.
