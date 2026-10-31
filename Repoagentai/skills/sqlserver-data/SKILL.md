---
name: sqlserver-data
description: "Modify UniAssets EF Core SQL Server schemas, data access, migrations and transaction locks; verify against isolated SQL Server databases."
---

# SQL Server hiện hành

- Nguồn chuẩn là SQL Server; xem [vận hành](../../../docs/SQL_Server_dotnet.md). LocalDB là môi trường phát triển, không cấu hình production.
- Migration riêng ở `src/UniAssets.SqlServer.Migrations`; không chỉnh/xóa migration đã áp dụng. Provider và migration PostgreSQL cũ đã gỡ; chỉ còn backup nguồn chuyển đổi.
- Giữ Unicode, collation phân biệt hoa/thường/dấu đã chọn, decimal(18,2), datetimeoffset và concurrency token Guid của ứng dụng. Unique grant phải bao gồm NULL; unique pending transfer dùng filtered index.
- Kiểm tra quyền/scope trước lọc và phân trang. Không dùng Redis làm nguồn quyền, phiên hoặc trạng thái nghiệp vụ.
- Ghi phiếu, tài sản, provenance và audit trong một transaction. Khóa `sp_getapplock` thuộc transaction, thời gian chờ hữu hạn, thứ tự khóa ổn định; kiểm tra lại trạng thái sau khi lấy khóa. Không retry ghi tự động.
- Truy vấn báo cáo nhiều bước dùng SNAPSHOT với ALLOW_SNAPSHOT_ISOLATION đã bật; REPEATABLE READ SQL Server không ngăn phantom inserts.
- Trigger cache đổi generation trong cùng transaction. EF tắt OUTPUT trực tiếp trên bảng có trigger. Không TRUNCATE/tắt trigger khi ứng dụng đang phục vụ nếu không có quy trình đổi generation tương ứng.
- Test concurrency/rollback/constraints trên database `uniassets_test_<GUID>` riêng; không dùng DB UniAssets. Backup/restore thử trước migration dữ liệu và giữ nguồn để đối chiếu; không reset tài khoản.
