# Luật kiểm tra lại logic trước khi bàn giao

Áp dụng sau mỗi nhiệm vụ hoặc chức năng hoàn thành, trước khi commit và giao cho người dùng. AI phải tự kiểm tra lại kết quả, không chỉ mô tả phần vừa viết.

## Quy trình bắt buộc

1. Đối chiếu yêu cầu với hành vi đã triển khai: đúng đầu vào, đầu ra, trạng thái và phạm vi; không thiếu nhánh nghiệp vụ hoặc thêm hành vi ngoài yêu cầu.
2. Đọc lại diff và các phần liên quan để lần theo luồng từ giao diện/API đến domain, database, cache và lịch sử nếu có. Kiểm tra tác động tới chức năng đang dùng và tính tương thích dữ liệu.
3. Với chức năng nghiệp vụ, kiểm tra những trường hợp liên quan: thành công, đầu vào sai, thiếu quyền/sai đơn vị, bản ghi không tồn tại, trạng thái không hợp lệ, thao tác lặp, lỗi phụ thuộc và cập nhật đồng thời. Chọn tình huống theo rủi ro thực tế của thay đổi; sửa tài liệu đơn thuần chỉ cần kiểm tra nội dung và liên kết.
4. Chạy build, kiểm tra kiểu, lint và kiểm thử phù hợp với phần thay đổi, theo công cụ dự án đang có. Với bug nghiệp vụ, thêm hoặc cập nhật kiểm thử hồi quy cho hành vi lỗi khi cần. Với UI, xem trang đã render và kiểm tra thao tác thực tế khi môi trường cho phép.
5. Kiểm tra phân quyền ở backend; giao diện ẩn nút chưa đủ. Với thay đổi nhiều bảng, kiểm tra transaction/rollback; với cache, kiểm tra scope và invalidation; với thao tác xác nhận/chốt, kiểm tra gửi trùng và cạnh tranh cập nhật.
6. Nếu phát hiện lỗi, sửa rồi kiểm tra lại phần bị ảnh hưởng. Chỉ coi chức năng hoàn thành sau khi các yêu cầu và kiểm tra bắt buộc đã đạt; không bàn giao lỗi đã biết như kết quả hoàn chỉnh.
7. Nếu không chạy được vì thiếu DB, Redis, trình duyệt hoặc cấu hình, nêu chính xác phần chưa xác minh và lý do. Phân biệt đọc mã, test mock và kiểm thử tích hợp thật; không tuyên bố logic đã đúng hoàn toàn khi chưa có bằng chứng cần thiết.
8. Khi kiểm tra đạt, thực hiện [luật Git commit](01-luat-git-commit.md), rồi bàn giao ngắn gọn: thay đổi gì, đã kiểm tra gì, kết quả và giới hạn còn lại.

## Điều kiện kết thúc

- Yêu cầu đã được đáp ứng, không còn lỗi đã biết trong phạm vi nhiệm vụ.
- Logic chính và các nhánh có rủi ro đã được xem lại; kiểm tra cần thiết có kết quả rõ ràng.
- Không có thay đổi ngoài phạm vi hoặc dữ liệu nhạy cảm bị đưa vào kết quả.
- Nếu còn phần bắt buộc bị chặn, báo trạng thái chưa hoàn thành/chưa xác minh thay vì ghi hoàn tất.
