# Dữ liệu vận hành mô phỏng của trường

Bộ `university-simulation-v1` dùng các tên tài sản hiện có để dựng một trường hợp vận hành có liên kết và lịch sử. Đây là **dữ liệu mô phỏng**, không phải xác nhận tài sản, nhân sự, nguyên giá hoặc giao dịch thực tế của trường nguồn. Thông tin bổ sung được ghi trong `Assets.Note` với nhãn `[SIM-UNI-V1]` và audit có trường `simulation`.

## Quy mô

| Thành phần | Số lượng |
|---|---:|
| Tài sản, giữ nguyên ID và mã | 4.468 |
| Khoa / bộ môn chuyên môn | 5 / 15 |
| Đơn vị toàn hệ thống, gồm trường và phòng ban | 25 |
| Tòa nhà / phòng / người phụ trách | 6 / 78 / 44 |
| Bàn giao đầu kỳ | 4.036 |
| Luân chuyển tiếp theo: đã nhận / chờ / hủy | 300 / 40 / 20 |
| Hồ sơ sửa chữa | 132 |
| Kiểm kê: đã chốt / mở | 20 / 4 |
| Dòng kiểm kê / ảnh minh chứng / ghi nhận thiết bị thừa | 1.271 / 24 / 9 |

Sáu hồ sơ tiếp nhận cũ giữ liên kết xuất xứ. Các bảng đăng nhập, token, claims chỉ có dữ liệu phát sinh từ chức năng tương ứng; không thêm bản ghi giả để lấp bảng kỹ thuật.

## Quy tắc xây dựng

- Phân loại thành thiết bị, nội thất, phần mềm, phương tiện, nhà/công trình và đất. Chỉ thiết bị/nội thất được bố trí trong phòng. Phần mềm, phương tiện, đất và công trình thuộc đơn vị quản lý, không đặt như thiết bị trong lớp học.
- Phân bổ phòng theo chuyên môn, loại tài sản và sức chứa. Phòng có tòa nhà, loại phòng, người phụ trách cùng đơn vị. Sức chứa là số tài sản, không phải số chỗ ngồi.
- Ngày mua, bảo hành, đơn giá VND và nhân sự đều được mô phỏng. Nguyên giá nguồn có đơn vị/chất lượng chưa được xác nhận không được coi là nguyên giá kế toán VND; toàn bộ dòng nguồn gốc vẫn nằm nguyên trong audit `import_source_unverified`.
- Mỗi tài sản đã bố trí có phiếu nhận đầu kỳ; 360 phiếu tiếp theo tạo các tình huống luân chuyển. Vị trí hiện tại khớp phiếu đã nhận cuối. Phiếu đang chờ giữ đúng vị trí gốc và tài sản đủ điều kiện.
- Sửa chữa có lịch sử new → received → progress → waiting → done hoặc rejected; giữ trạng thái tài sản tương ứng. Phân công kỹ thuật viên trên phạm vi của công việc; mở rộng grant kỹ thuật viên sang năm khoa và phòng CNTT. Không đổi mật khẩu hoặc danh tính đăng nhập.
- Kiểm kê trải theo thời gian trong 24 tháng. Snapshot đã chốt phải khớp lịch sử **tại ngày kiểm kê**, có thể khác tài sản hiện tại. Bốn đợt mở có thiếu, hỏng, chưa ghi nhận và thiết bị thừa để thực hành đối chiếu. Ảnh là minh chứng mô phỏng, không chứng minh hiện trạng vật lý.
- Giữ nguyên 7 tài khoản và mật khẩu hiện có. Người lập phiếu và người xử lý có quyền tương ứng; tài khoản kiểm kê chỉ lập trong khoa CNTT, admin lập ngoài phạm vi đó.

## Dựng và kiểm tra

Dừng API trước khi áp dụng. Dùng SDK/Node của dự án và build phiên bản hiện tại trước:

```powershell
. ./tools/use-dev-tools.ps1
dotnet build UniAssets.sln --no-restore -m:1 -nr:false -p:UseSharedCompilation=false
./tools/prepare-university-data.ps1
./tools/prepare-university-data.ps1 -Apply
```

Lệnh không có `-Apply` chỉ thay đổi bản sao có tên `uniassets_test_<guid>`. Mỗi lần đều sao lưu DB `UniAssets` kèm checksum, khôi phục bản sao, migration, dựng SQL từ snapshot phiên bản tài sản và kiểm tra trước khi cho phép áp dụng. Chỉ dùng SQL Server LocalDB trên máy phát triển.

Kiểm tra gồm: lỗi cố ý cuối transaction để xác nhận rollback, bất biến dữ liệu, chuỗi bàn giao, trạng thái sửa chữa, snapshot lịch sử, chạy lại không trùng, checksum tài khoản và bảo toàn nội dung audit nguồn, `DBCC CHECKDB`. Khi tài sản đổi version sau khi xuất snapshot, SQL từ chối cập nhật. Marker hoàn tất giúp lần chạy lại không ghi đè những thao tác người dùng thực hiện sau đó.

Backup, input, SQL sinh ra, log và báo cáo số lượng nằm trong `.local/`, không đưa vào Git. Bộ dữ liệu cũ được thay thế trong các bảng nghiệp vụ; audit nguồn được giữ nguyên, audit chứng từ cũ vẫn là dấu vết lịch sử. Không chạy lại bộ nạp 66 tài sản cũ trên DB này.

Có thể kiểm tra riêng ngay sau khi nạp:

```powershell
sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/verify-university-simulation.sql
npm start
```

File kiểm tra xác nhận trạng thái của kịch bản vừa nạp. Sau khi người dùng thay đổi nghiệp vụ, kết quả cần được đánh giá theo các thay đổi đó; không dùng script nạp lại để xóa công việc mới.

## Xác minh ngày 31/10/2026

Đã áp dụng trên LocalDB sau khi chạy thử bằng bản sao và kiểm tra rollback. Kết quả: Angular build, 23 frontend tests, 13 unit tests, 62 integration/browser tests và 3 kiểm thử phân loại Python đều đạt. Đã mở web trên desktop/mobile, kiểm tra 78 phòng, các tab tòa nhà/nhân sự, tìm kiếm/phân trang, form dữ liệu phòng, lịch sử tài sản và các trang nghiệp vụ; cả 7 tài khoản hiện có đăng nhập được.

32 phần mềm, 5 phương tiện, 210 nhà/công trình và 2 đất không có vị trí phòng. Đã kiểm tra riêng lỗi phân loại do chữ hoa/thường để tránh biến phần mềm thành thiết bị. Tài khoản/mật khẩu và nội dung 4.402 audit nhập nguồn được đối chiếu trước/sau, không thay đổi. Chạy lại công cụ trên DB đã hoàn tất không nạp trùng hoặc ghi đè.
