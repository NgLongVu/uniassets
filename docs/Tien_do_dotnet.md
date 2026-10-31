# Trạng thái hiện hành

Bản .NET/Angular vận hành trên SQL Server LocalDB và Redis. Đã có OIDC/JWT, tài khoản và phân quyền theo đơn vị, phòng/tài sản, bàn giao, sửa chữa, kiểm kê và báo cáo Excel. Xem [vận hành](Phat_trien_dotnet.md), [DB](SQL_Server_dotnet.md).

Hồ sơ công khai là nguồn tham khảo độc lập, không tự chuyển thành tài sản nghiệp vụ. Dữ liệu nguồn được giữ nguyên; tài khoản hiện có không bị reset. Không tạo dữ liệu giả vào DB vận hành. Bản Node.js cũ đã được gỡ khỏi cây mã nguồn, còn trong lịch sử Git; tiến độ giai đoạn trước tra cứu trong lịch sử Git.

LocalDB phục vụ máy hiện tại; chưa triển khai production. Docker Compose chưa chạy thử. Hiệu năng production chưa được đo; không suy rộng benchmark local thành sức chịu tải hệ thống.

Đợt rà soát 31/10 đã sửa giới hạn đồng bộ kiểm kê, snapshot báo cáo Excel, chặn seed qua API vận hành; gỡ bản cũ khỏi cây mã nguồn và chuyển lệnh gốc sang stack hiện hành; bổ sung tiếp nhận có đối soát/provenance và gửi lại an toàn; thu hẹp khóa ghi theo tài sản/phòng/phiếu. Luồng mới phải được dùng với hồ sơ đã kiểm chứng, không tự điền dữ liệu giả vào DB.

Xác minh sau đợt sửa: build .NET/Angular đạt; 13 unit .NET, 49 integration/browser SQL Server + Redis, 20 Angular tests đạt (82 kiểm thử hiện hành). Ba test Python của công cụ chuyển đổi đã gỡ cùng công cụ. Browser test bao gồm đối soát/tiếp nhận trên desktop/mobile. Backup trước migration và restore bản sau migration với DBCC CHECKDB đạt; checksum tài khoản/quyền giữ nguyên. DB vận hành giữ 4.402 hồ sơ nguồn, 7 tài khoản, 7 grant; không phát sinh tài sản/phòng/tiếp nhận do kiểm thử. Lệnh `npm start` mới đã được chạy thực tế.

Đã gỡ provider/package Npgsql, các nhánh PostgreSQL trong API/transaction/cache/model, migration PostgreSQL và công cụ chuyển đổi một lần. Model SQL Server không đổi so với migration cuối; lịch sử migration SQL Server và dữ liệu vận hành giữ nguyên. Bộ kiểm tra Excel trình duyệt dùng dependency fflate/jsdom khai báo trong web, không phụ thuộc node_modules gốc đã xóa.
