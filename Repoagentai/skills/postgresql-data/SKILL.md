---
name: postgresql-data
description: "Design or migrate UniAssets PostgreSQL schemas and EF Core/Npgsql persistence with scoped queries, constraints, transactions and concurrency control. Use only for archived PostgreSQL source inspection and migration recovery; current persistence uses sqlserver-data."
---

# PostgreSQL — chỉ dùng cho nguồn lưu trữ

Dự án hiện dùng SQL Server. Với code/schema mới, đọc [sqlserver-data](../sqlserver-data/SKILL.md). Các hướng dẫn bên dưới chỉ áp dụng khi xử lý nguồn PostgreSQL cũ.

## Schema và migration

- PostgreSQL là nguồn dữ liệu nghiệp vụ chuẩn. Dùng EF Core với Npgsql hoặc công cụ migration đã chọn; kiểm tra tương thích phiên bản, không duy trì hai nguồn migration cạnh tranh.
- Giữ ID nghiệp vụ và ánh xạ ID cũ khi chuyển dữ liệu; không bắt buộc đổi toàn bộ sang UUID. Chọn khóa kỹ thuật và mã hiển thị có chủ đích.
- Dùng `timestamptz` cho thời điểm, `date` cho ngày mua/bảo hành, `numeric` hoặc số nguyên đơn vị tiền nhỏ nhất cho tiền. Không dùng số thực cho chi phí.
- Khai báo NOT NULL khi bắt buộc; FK và hành vi xóa tường minh; UNIQUE cho email chuẩn hóa, mã tài sản, grant và cặp phiếu/tài sản. CHECK cho enum, chi phí không âm, ngày và phạm vi hợp lệ.
- Email chuẩn hóa nhất quán trước lưu và có unique constraint/index phù hợp trong DB, không chỉ kiểm tra tồn tại ở application.
- Chặn vòng lặp cây đơn vị và quan hệ cha-con sai bằng domain logic trong giao dịch phù hợp. FK đơn thuần không ngăn được chu trình nhiều cấp.
- Dùng migration có phiên bản; seed quyền/danh mục chạy lại an toàn, không reset mật khẩu hoặc tạo tài khoản mẫu vào DB thật.
- Khi đổi schema đang có dữ liệu: thêm cấu trúc tương thích, backfill, kiểm chứng rồi mới siết constraint/bỏ cột. Thử migration và phục hồi trên bản sao; không coi down migration là cách khôi phục dữ liệu đã xóa.

## Truy vấn

- Scope theo quyền trước filter/sort/page/count/aggregate/export. Không tải toàn bộ bảng để lọc tại frontend hoặc application.
- Query tham số hóa, DTO projection, `AsNoTracking` cho read-only. Allowlist trường sort và giới hạn page size, timeout; tránh N+1.
- Index theo truy vấn thực tế, đặc biệt FK dùng join/xóa và các bộ lọc đơn vị/phòng/trạng thái. Dùng EXPLAIN trên dữ liệu đại diện; EXPLAIN ANALYZE thực sự chạy câu lệnh, chỉ dùng khi phù hợp.
- Partial unique index chặn nhiều phiếu bàn giao `pending` cho cùng tài sản. Duy trì CHECK/FK để bảo vệ dữ liệu ngoài luồng ứng dụng.
- Với bảng live lớn, cân nhắc `CREATE INDEX CONCURRENTLY`; thao tác này không chạy trong transaction block thông thường, phải cấu hình migration tương ứng.

## Transaction và cạnh tranh

- Bao trùm phiếu + tài sản + lịch sử + audit trong một transaction. Kiểm tra điều kiện sau khi lấy khóa/đọc phiên bản bên trong transaction.
- Dùng concurrency token/version rõ ràng hoặc `SELECT ... FOR UPDATE` cho xác nhận/hủy/chốt. SQL Server `rowversion` không dùng nguyên dạng cho PostgreSQL; chọn token ứng dụng hoặc cơ chế Npgsql được phiên bản hỗ trợ.
- Cập nhật có điều kiện trạng thái/phiên bản và kiểm tra số dòng bị ảnh hưởng; trả 409 nếu đã đổi. Khóa theo thứ tự ổn định khi chạm nhiều tài sản.
- Unique constraint là hàng rào cuối cho race tạo trùng. Serializable có thể abort; chỉ retry toàn bộ transaction với số lần hữu hạn và không lặp side effect ngoài DB.
- Kiểm kê kiểm tra snapshot hiện tại và hoàn tất trong cùng giao dịch; khóa theo bộ tài sản/phạm vi khi cần ngăn thay đổi đồng thời hoặc phantom. Khóa trong bộ nhớ không bảo vệ nhiều instance.

## Xác minh

- Chạy integration test trên PostgreSQL thật, có DB/schema test riêng; không dùng EF InMemory/SQLite để kết luận về khóa, partial index và transaction.
- Kiểm tra migration từ schema cũ, unique race, xác nhận/hủy đồng thời, rollback giữa chừng, phạm vi dữ liệu và tổng báo cáo.
- Chuyển SQL Server cần đối chiếu null, boolean, collation/email, ngày và ID; loại cú pháp/driver SQL Server ở code mới. Phụ thuộc SSMS chỉ là chế độ local cũ, không đưa sang làm điều kiện chạy PostgreSQL.
