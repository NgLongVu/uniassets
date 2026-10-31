# Trạng thái hiện hành

Bản .NET/Angular vận hành trên SQL Server LocalDB và Redis. Đã có OIDC/JWT, tài khoản và phân quyền theo đơn vị, phòng/tài sản, bàn giao, sửa chữa, kiểm kê và báo cáo Excel. Xem [vận hành](Phat_trien_dotnet.md), [DB](SQL_Server_dotnet.md).

Hồ sơ công khai là nguồn tham khảo độc lập, không tự chuyển thành tài sản nghiệp vụ. Dữ liệu nguồn được giữ nguyên; tài khoản hiện có không bị reset. Không tạo dữ liệu giả vào DB vận hành. Bản Node.js và tiến độ giai đoạn trước được lưu tại `legacy/` và `docs/archive/`.

LocalDB phục vụ máy hiện tại; chưa triển khai production. Docker Compose chưa chạy thử. Hiệu năng production chưa được đo; không suy rộng benchmark local thành sức chịu tải hệ thống.
