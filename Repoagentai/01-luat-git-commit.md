# Luật commit sau khi hoàn thành nhiệm vụ hoặc chức năng

Áp dụng cho mọi nhiệm vụ có thay đổi file trong dự án khi AI sử dụng bộ hướng dẫn Repoagentai.

1. Sau mỗi nhiệm vụ hoặc chức năng hoàn chỉnh, phải tạo Git commit trước khi bàn giao. Nếu nhiệm vụ gồm nhiều chức năng độc lập, commit riêng từng chức năng khi đã hoàn thành và kiểm tra đạt.
2. Trước khi commit, thực hiện [luật kiểm tra logic](02-luat-kiem-tra-logic.md). Không coi code mới viết xong hoặc chỉ chạy đúng cú pháp là chức năng đã hoàn thành.
3. Tiêu đề commit phải bằng tiếng Việt, có dấu, ngắn gọn và mô tả thay đổi cụ thể. Có thể giữ tên công nghệ, mã lỗi hoặc định danh kỹ thuật khi cần.
4. Kiểm tra `git status` và diff trước khi stage; chỉ stage các thay đổi thuộc nhiệm vụ. Không gom thay đổi chưa liên quan của người dùng, file bí mật, `.env`, dữ liệu thật hoặc file sinh ra không cần thiết vào commit. Không dùng `git add .` khi chưa kiểm tra toàn bộ phạm vi.
5. Kiểm tra diff đã stage trước khi commit; bảo đảm không thiếu file cần thiết, không chứa mật khẩu/token và không có thay đổi ngoài phạm vi. Sau commit, xác minh commit đã tạo thành công và kiểm tra trạng thái working tree.
6. Trong kết quả bàn giao, nêu mã commit, tiêu đề tiếng Việt, phần đã kiểm tra và giới hạn còn lại. Không tự push, amend commit, bỏ qua hook bằng `--no-verify` hoặc viết lại lịch sử nếu người dùng chưa yêu cầu.
7. Nếu chưa có Git repository, thiếu cấu hình danh tính, hook lỗi hoặc commit bị chặn: giữ nguyên thay đổi, báo rõ nguyên nhân và trạng thái chưa commit. Không tự tạo repository, thay danh tính Git hoặc tuyên bố đã commit thành công. Không tạo commit rỗng cho nhiệm vụ chỉ phân tích, trả lời hoặc không thay đổi file.

Ví dụ tiêu đề:

- `Thêm xác thực tài khoản và phân quyền theo đơn vị`
- `Sửa lỗi xác nhận bàn giao đồng thời`
- `Hoàn thiện lưu nháp và chốt kiểm kê`
- `Bổ sung luật commit và kiểm tra logic trước bàn giao`
