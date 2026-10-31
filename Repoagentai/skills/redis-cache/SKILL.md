---
name: redis-cache
description: "Add or review Redis caching and distributed rate limits for an ASP.NET Core and SQL Server application, including scoped cache keys, invalidation and outage behavior. Use only when Redis behavior changes."
---

# Redis — hướng dẫn bổ sung

Phần này được biên soạn cho stack người dùng chọn. Hai repo đã lọc không cung cấp rule Redis chuyên biệt; không trình bày nội dung này như bản sao từ upstream.

## Dùng đúng vai trò

- SQL Server giữ tài sản, phiếu, phiên/quyền chuẩn và lịch sử. Redis mặc định chỉ giữ dữ liệu có thể dựng lại; không dùng cache làm bằng chứng đã xác nhận/chốt.
- Chỉ cache truy vấn có lợi ích đo được: danh mục ít đổi hoặc tổng hợp tốn chi phí. Trước khi thêm cache, sửa N+1, index và phân trang.
- Dùng client tích hợp .NET phù hợp, ví dụ StackExchange.Redis; tái sử dụng connection multiplexer, đặt timeout hữu hạn và không mở kết nối mới mỗi request.
- Secret/endpoint nằm trong cấu hình server; dùng network isolation, ACL/TLS theo môi trường. Không cache mật khẩu, raw token hoặc toàn bộ DTO tài khoản nhạy cảm.

## Key, hết hạn và invalidation

- Key có namespace môi trường, loại dữ liệu và phiên bản schema. Kết quả có phân quyền phải bao gồm principal hoặc định danh scope hiệu lực, phiên bản quyền và bộ lọc chuẩn hóa; không chia sẻ key báo cáo cho người có quyền khác nhau.
- Định nghĩa TTL theo độ chấp nhận dữ liệu cũ; thêm jitter cho tập key lớn. Đặt giới hạn payload và memory; kiểm tra hit/miss, latency và eviction.
- Dùng cache-aside. Chỉ invalidate sau khi DB commit; transaction rollback không được phát sinh cache như đã ghi thành công.
- Xét race: request đọc cũ có thể ghi cache sau invalidation. Với báo cáo nhiều key, dùng generation/version để key cũ hết hiệu lực; khi cần bảo đảm invalidation sau commit qua sự cố, dùng outbox SQL Server và worker idempotent.
- Không dùng `KEYS *`, `FLUSHALL` hoặc xóa toàn namespace để xử lý một cập nhật. Xác định key/version ảnh hưởng từ đơn vị, tài sản hoặc module đã thay đổi.
- Chống nhiều request cùng tái tạo một key bằng coalescing/lock ngắn khi thực sự cần; lock có owner token và release có điều kiện. Redis lock không thay thế constraint/transaction SQL Server.

## Quyền, rate limit và lỗi

- Chưa cache quyền trong giai đoạn đầu. Nếu thêm, yêu cầu khóa/thu hồi quyền ở request tiếp theo phải được giữ bằng kiểm tra trạng thái/version tại nguồn tin cậy; chỉ TTL ngắn không đủ.
- Cache đọc thông thường lỗi: truy vấn SQL Server với giới hạn tải; không trả dữ liệu của scope khác hoặc dùng cache cũ để cấp quyền ghi.
- Phân biệt cache tùy chọn với thành phần bảo mật bắt buộc. Rate limit/session store bắt buộc lỗi thì dùng fallback bảo thủ đã thiết kế hoặc trả lỗi; không âm thầm mở quyền hoặc bỏ giới hạn đăng nhập.
- Bộ đếm rate limit dùng thao tác atomic có cửa sổ hết hạn; không ghép INCR và EXPIRE rời rạc nếu có thể để lại key không hết hạn khi lỗi.
- Nếu cần đăng xuất/thu hồi ngay, mô tả rõ dữ liệu chuẩn, cơ chế kiểm tra và hành vi khi Redis mất kết nối. Không dùng JWT tự chứa dài hạn rồi hứa thu hồi tức thì khi chưa có cơ chế.

## Xác minh

- Test cache hit/miss/TTL, invalidation sau commit, rollback, hai scope khác nhau, thay đổi quyền, stale-fill race và timeout Redis.
- Test Redis thật cho atomic rate limit/expiry; mock chỉ kiểm tra application orchestration. Đo số query DB và thời gian phản hồi trước/sau, không kết luận nhanh hơn chỉ vì đã thêm Redis.
