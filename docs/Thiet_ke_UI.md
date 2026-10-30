# Giao diện quản trị UniAssets

Triển khai ngày 30/10/2026 theo kế hoạch đã thống nhất, tham khảo các pattern Supabase Studio đã chuyển thể trong `Repoagentai/skills/supabase-studio-ui`. Giữ Angular 22, .NET 10, PostgreSQL và xác thực JWT/OIDC hiện có.

## Phần đã triển khai

- Khung ứng dụng có sidebar theo quyền, nhóm nghiệp vụ/quản trị, breadcrumb, tài khoản và đăng xuất chung. Điện thoại dùng menu mở/đóng, giữ focus bàn phím.
- Bảng, bộ lọc, tiền/ngày, màu trạng thái, thông báo tải/rỗng/lỗi dùng cùng hệ giao diện. Trạng thái luôn có chữ.
- Tài sản: tìm mã/tên, đơn vị, phòng, tình trạng, xóa lọc và phân trang bằng API. Bộ lọc/page nằm trong query params; Back khôi phục ngữ cảnh. Phản hồi tải cũ không ghi đè lần tải mới. Panel có thông tin, lịch sử dễ đọc, bàn giao, sửa chữa và chỉnh sửa.
- Bàn giao: phân biệt nơi giao/nơi nhận, trạng thái, sửa thông tin và điều chỉnh đích theo các quyền hiện có.
- Sửa chữa: tên thiết bị/phòng, người phụ trách, tiến độ, chi phí đang ghi nhận/đã xác nhận và các hành động theo trạng thái/quyền.
- Kiểm kê: panel rộng; số đã ghi nhận/khớp/chênh lệch và lọc kết quả theo toàn bộ chi tiết đã tải. Giữ đúng chỉ số FormArray khi lọc; sau chốt khóa trường/ảnh. Ảnh có xem lớn. Tải ảnh không tải lại form; thao tác làm tải lại dữ liệu yêu cầu lưu bản nháp trước.
- Tài khoản: panel tách thông tin, vai trò/phạm vi và bảo mật; cấu hình quyền hiển thị tên tiếng Việt.
- Cơ cấu: cây đơn vị và phòng theo đơn vị được chọn. Báo cáo giữ bộ lọc, chi phí tách riêng và xuất Excel theo bộ lọc đã áp dụng. Tổng quan có số liệu thật và yêu cầu sửa chữa gần đây trong scope.
- Panel giữ/trả focus; nút Đóng, Escape, backdrop, browser Back và đăng xuất có xác nhận bản nháp. Form có phản hồi lỗi từng trường. Lỗi ghi giữ nội dung nhập; có đóng và tải lại dữ liệu sau khi xác nhận bỏ bản nháp.

## Hợp đồng API hiển thị

`GET /api/v1/transfers` và `GET /api/v1/tickets` bổ sung tên liên quan vào read model, đồng thời nhận filter `assetId`. Các trường cũ giữ nguyên; danh sách được lọc quyền/ownership/assignment trước khi lấy tên và phân trang. Tên chỉ dùng nhận diện đối tượng của phiếu đã được phép đọc; không cấp quyền đọc/sửa toàn bộ danh mục cho người xem phiếu.

Không có migration hoặc thay đổi dữ liệu tài sản, tài khoản, phòng, phiếu và ảnh phát triển trong đợt UI này.

## Kiểm tra

Chạy `./tools/test-dotnet.ps1`: build production, 18 Angular tests, 12 domain tests và 34 integration/browser tests. Browser test chạy API thật trên PostgreSQL test riêng; không ghi nghiệp vụ vào DB phát triển.

Các hồi quy UI bổ sung trong `web/tests/ui-flow.cjs` và `operations-flow.cjs`: bản nháp khi Escape/backdrop/Back, trả focus, khôi phục filter, giữ form khi HTTP 409 (giả lập riêng phản hồi lỗi UI), ảnh xem lớn, tải ảnh không mất nháp, chặn đồng bộ nháp chưa lưu, chốt kiểm kê và menu mobile. Các luồng tạo/sửa, bàn giao, sửa chữa, kiểm kê và Excel vẫn kiểm tra với API thật.

Kiểm tra giao diện đọc trên dữ liệu phát triển với 7 vai trò: admin, manager, faculty, department, inventory, lecturer, technician; kích thước 375/768/1440 px. Ảnh nằm trong `.local/verification/studio-*.png`, không đưa dữ liệu thử vào source.

Ngày 30/10/2026 đã khởi tạo Git local trên nhánh `main` theo yêu cầu người dùng; commit dùng tiêu đề tiếng Việt, dữ liệu local và bản sao lưu được ignore.

Rà soát sau triển khai và các hồi quy đã sửa: [Rà soát logic/UI](Ra_soat_logic_UI.md).

## Hướng giao diện DashStack

Theo lựa chọn tiếp theo của người dùng, giao diện chuyển sang phong cách sáng của [DashStack của Seju](https://www.figma.com/community/file/1324762163080748317): accent xanh dương, sidebar trắng với mục chọn màu xanh, card trắng bo góc và icon trên nền pastel. Tham khảo preview công khai trên Figma; không import file `.fig`, hình ảnh hay thương hiệu của mẫu. Theme SCSS và giao diện Angular được viết tại dự án trong `web/src/styles/_dashstack.scss`.

Dashboard bổ sung biểu đồ tình trạng tài sản, có bảng số liệu tương ứng để đọc được bằng công cụ hỗ trợ. Dữ liệu lấy từ API summary theo scope: tốt = tổng - hỏng - đang sửa - ngừng sử dụng; không có tài sản thì hiện trạng thái rỗng. Lối tắt công việc chỉ dẫn đến các module đã được cấp quyền. Không đưa số liệu tăng trưởng, xu hướng hay biểu đồ lịch sử giả vào dashboard.

Giữ nguyên form, panel, bộ lọc URL, xác nhận bản nháp và nghiệp vụ API. Thêm đối chiếu biểu đồ với summary API trong browser test. Kiểm tra trang tổng quan và danh sách ở 375/768/1440 px, tương phản chữ và 7 vai trò.

## Chọn tài sản/phòng với danh mục lớn

Các ô chọn tài sản/phòng hỗ trợ nhập mã hoặc tên để tìm phía server, 20 kết quả mỗi trang. Giữ giá trị đã lưu dù nằm ngoài trang hiện tại; không đổi ID chỉ vì tìm kiếm hoặc chuyển trang. Khi tải lỗi, hiển thị lỗi/thử lại và giữ giá trị cũ. Với phòng quan sát trong kiểm kê, chỉ tải danh mục khi tương tác. Tìm kiếm chỉ thay nội dung danh mục, không kích hoạt cảnh báo mất bản nháp; thay lựa chọn mới làm form thay đổi.

Danh sách Đơn vị & phòng phân trang phòng tại server, giữ nguyên cây đơn vị. Các trường đơn vị/phòng của đợt kiểm kê đã tạo được khóa, phù hợp điều kiện backend chỉ cho sửa tên đợt.
