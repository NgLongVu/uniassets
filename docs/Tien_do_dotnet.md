> Cập nhật 31/10/2026: người dùng đã chọn SQL Server thay PostgreSQL. Hướng dẫn hiện hành: [SQL Server](SQL_Server_dotnet.md). Các mục PostgreSQL bên dưới mô tả giai đoạn trước; không dùng để cấu hình bản hiện tại.

# Trạng thái bản .NET / Angular

Cập nhật ngày 30/10/2026 (Asia/Bangkok). Đây là bản phát triển local, chưa phải nghiệm thu production. Không tự nạp dữ liệu nghiệp vụ mẫu vào database đang dùng.

Đã áp dụng 7 migration vào `uniassets_dev` và mở lại API `127.0.0.1:5180` / Angular `127.0.0.1:4200`. Kiểm tra sau khởi động: API ready, web HTTP 200. DB giữ 7 tài khoản đã tạo trước đó. Bộ dữ liệu minh họa từng tạo đã được xóa theo yêu cầu mới nhất ngày 30/10/2026, sau khi sao lưu và khôi phục kiểm tra. Hiện các bảng nghiệp vụ trống; vẫn giữ 7 tài khoản và 7 grant. Xem lịch sử tại [Dữ liệu kiểm thử](Du_lieu_kiem_thu.md). Đã nhập 4.402 dòng hồ sơ công khai Đại học Tây Nguyên vào bảng `PublishedAssets`, có trang `/published-assets`; giữ nguyên dữ liệu nguồn, chưa chuyển thành tài sản đang quản lý. Backup trước/sau migration đã khôi phục thử thành công vào DB riêng, giữ nguyên 7 tài khoản.

## Chức năng có API và giao diện

| Phân hệ | Đã triển khai |
|---|---|
| Xác thực | Identity, OIDC Code + PKCE, JWT, refresh rotation, thu hồi phiên, logout, kiểm tra token entry thật |
| Tài khoản | Tìm kiếm/phân trang, tạo, sửa họ tên, khóa/mở, đặt lại mật khẩu, cấp nhiều grant vai trò/đơn vị/phạm vi, xóa tài khoản chưa có lịch sử |
| Quyền | Danh mục 7 vai trò, cấu hình quyền vai trò thường, không cấp quyền quản trị bảo mật qua vai trò thường; admin nền không được sửa quyền |
| Cơ cấu | Thêm/sửa/xóa đơn vị, kiểm tra chu trình; phòng có mã duy nhất và đơn vị phụ trách; FK chặn xóa dữ liệu liên kết |
| Tài sản | Thêm/sửa/xóa có điều kiện, lọc/phân trang, giá/ngày bảo hành, tình trạng có lý do và lịch sử; bố trí/chuyển vị trí qua bàn giao |
| Bàn giao | Lập/sửa phiếu chờ, xác nhận bởi đơn vị nhận, hủy, chặn pending trùng; metadata phiếu đã nhận; điều chỉnh đích bằng command riêng có quyền xác nhận và chặn nghiệp vụ tiếp theo |
| Sửa chữa | Báo sự cố tài sản/phòng, sửa/xóa phiếu mới, phân công người có quyền phù hợp, tiến độ, trả lại, từ chối, xác nhận hoàn tất, chi phí và đồng bộ tình trạng tài sản |
| Kiểm kê | Snapshot theo phòng + scope, chặn mở trùng tài sản, ghi nhận nháp, ảnh xem trước/tải/gỡ, đồng bộ giữ ID/lịch sử, thiết bị thừa và xử lý, chốt khi khớp, khóa kết quả/ảnh sau chốt |
| Báo cáo | Tổng tài sản/nguyên giá/tình trạng, bàn giao, kiểm kê, sự cố phòng/tài sản, tách chi phí dự kiến/đã xác nhận; Excel thật gồm 3 sheet từ cùng bộ lọc |
| Tổng quan | Số liệu từ PostgreSQL theo quyền, liên kết đến các phân hệ; thông tin tài khoản và chi tiết phạm vi |

## Chính sách đã áp dụng

- Quyền hành động và scope được kiểm tra tại API; đổi phòng không làm thay đổi quyền sở hữu tài sản. Phòng dùng chung có thể chứa tài sản của đơn vị khác.
- Chỉ người quản lý cơ cấu toàn trường được đổi cây đơn vị. Cấp vai trò và đặt lại mật khẩu cần admin toàn trường. Manager không được thay tài khoản admin. Không được bỏ admin hoạt động cuối cùng.
- Tài khoản mới chưa được cấp vai trò. Admin cấp quyền sau khi tạo; không có endpoint tự đăng ký và tự nâng quyền.
- Tài sản mới chưa bố trí phòng. Chỉ bàn giao tài sản tốt, không có sửa chữa đang mở. Phiếu đã nhận được sửa người nhận/lý do; thay đích phải dùng `POST /transfers/{id}/correction`. Phiếu đã xử lý được giữ để bảo toàn lịch sử.
- Sửa chữa: new → received (phân công) → progress → waiting → done. waiting → progress cần lý do; new/received → rejected cần quyền xác nhận và lý do. done/rejected kết thúc. Giảng viên chỉ xem/sửa yêu cầu của mình; kỹ thuật viên chỉ xử lý việc được giao.
- Kiểm kê lưu tập đơn vị tại lúc tạo, giao với scope được cấp; self không tự thành subtree. Chốt so sánh cả danh sách, phiên bản, vị trí, đơn vị, tình trạng thực tế và thiết bị thừa chưa xử lý.
- Tất cả thay đổi dữ liệu nghiệp vụ dùng giao dịch PostgreSQL và khóa giao dịch chung. Cách này bảo vệ cạnh tranh giữa bàn giao, sửa chữa và chốt kiểm kê; cần đo tải trước khi chuyển sang khóa nhỏ hơn. Không dùng khóa bộ nhớ để thay tính toàn vẹn DB.
- Code/refresh redemption dùng khóa PostgreSQL trước bước OpenIddict đọc token, không cache token entity, để chặn gia hạn đồng thời qua nhiều instance.
- Ảnh PNG/JPEG được kiểm tra chữ ký, tối đa 5 MB/ảnh và 5 ảnh/dòng; lưu bytea trong DB để ảnh và metadata cùng giao dịch/backup. API ảnh có kiểm tra quyền trước trả nội dung.
- Audit lưu actor, thời điểm, đối tượng và thay đổi cùng transaction. Không lưu mật khẩu/token trong audit.

## Kiểm chứng

- Build .NET với warnings-as-errors và Angular production build.
- 13 unit test domain/cache key, 41 integration/browser test PostgreSQL/Kestrel/Redis thật, 20 frontend unit test và 3 Python test chuẩn bị import (bộ kiểm tra ngày 30/10/2026).
- E2E Edge: đăng nhập → tạo tài khoản/cấp quyền → tạo đơn vị/phòng → tài sản → bàn giao/xác nhận → sửa metadata → báo sự cố/phân công/hoàn tất → kiểm kê/ảnh/thiết bị thừa/chốt → báo cáo và xuất Excel. Kiểm tra file tải bằng ExcelJS, form khóa sau chốt, responsive 375 px và logout thu hồi JWT.
- Các ca âm gồm manager tác động admin, admin cuối cùng, scope self/subtree, sửa phiếu người khác, kỹ thuật viên chưa phân công, stale version, confirm/cancel đồng thời, rollback nhiều dòng, kiểm kê trùng/snapshot đổi, ảnh ngoài scope và sửa ảnh sau chốt.
- Test tạo DB riêng `uniassets_test_<guid>`, không seed dữ liệu nghiệp vụ vào `uniassets_dev`.
- Có công cụ backup và khôi phục kiểm tra vào DB tạm riêng. Dump phát triển chứa thông tin nhạy cảm, nằm trong `.local` đã ignore.

## Giới hạn còn lại

- **Chưa chuyển dữ liệu thật từ SQL Server:** kiểm tra kết nối ngày 30/10 không truy cập được instance cấu hình. Không dùng file SQLite cũ hoặc tài khoản sinh thử để giả làm dữ liệu chuyển đổi.
- **Redis đã chạy và tích hợp:** cache báo cáo tổng hợp/hồ sơ công khai theo principal/scope/filter, generation PostgreSQL và fallback khi Redis ngừng; xem [Redis](Redis.md). Chưa kiểm chứng Docker hoặc vận hành Redis production.
- Chưa triển khai production, HTTPS proxy, certificate rotation, monitoring, backup ngoài máy hoặc cutover. Không coi việc build/test local là nghiệm thu các hạng mục này.
- Lookup tài sản/phòng đã chuyển sang API tìm kiếm có phân trang (20 dòng/trang, API tối đa 50), không còn tải toàn danh mục khi mở form. Một đợt kiểm kê vẫn tối đa 1.000 tài sản; Excel tối đa 20.000 dòng/phân hệ. Lịch sử bàn giao/sửa chữa gắn một tài sản vẫn dùng helper tải tối đa 5.000 dòng; cần phân trang lịch sử và export nền nếu vượt ngưỡng.
- Excel hiện gồm tổng hợp, tài sản và sửa chữa, không sao chép toàn bộ định dạng/bộ báo cáo chuyên sâu của bản cũ. Chưa có CSV ở bản mới.
- Đã khởi tạo Git local trên nhánh `main` ngày 30/10/2026 theo yêu cầu người dùng. Commit dùng tiêu đề tiếng Việt; chưa cấu hình remote hoặc push.

## Tối ưu danh mục và đo đọc local — 30/10/2026

- Thêm `GET /api/v1/lookups/assets` và `/lookups/rooms`: lọc quyền trước tìm kiếm, đếm và phân trang; tra cứu ID đã chọn cũng giữ scope. Giới hạn từ khóa 150 ký tự.
- Form bàn giao, sửa chữa, tạo kiểm kê, phòng quan sát, lọc tài sản và báo cáo dùng cùng component tìm kiếm. Giữ nhãn/ID đã chọn khi đổi trang; lỗi HTTP có thử lại; hủy request cũ. Tìm kiếm không làm bẩn form nghiệp vụ, chọn giá trị có làm bẩn form.
- Phòng quan sát chỉ tìm danh mục khi người dùng tương tác, tránh gửi hàng trăm request khi mở kiểm kê. Phiếu đã lưu hiển thị tên phòng từ DTO được cấp quyền, không cần tải toàn bảng phòng để nối tên.
- Danh sách phòng hỗ trợ tìm mã/tên, lọc đúng đơn vị và phân trang tại API. Tìm tên tiếng Việt dùng collation Unicode `pg_c_utf8` của PostgreSQL 18, hoạt động cả khi cluster local khởi tạo với locale C.
- Test DB cô lập thêm 5.001 tài sản và 5.001 phòng, tìm bản ghi sau ngưỡng cũ, kiểm tra page size tối đa, scope và 8 lượt đọc đồng thời mỗi danh mục. Số đo 20 request đọc tuần tự sau warm-up được lưu tại `.local/verification/lookup-benchmark.json`. Đây là phép đo local quy mô nhỏ, chưa phải kiểm chứng tải production hoặc tải ghi.
- Chưa có căn cứ từ phép đo này để thêm Redis cho lookup. Đợt tích hợp sau đã dùng Redis cho báo cáo tổng hợp và hồ sơ công khai, chưa cache lookup tài sản/phòng.

## Redis — đã triển khai local ngày 30/10/2026

Redis 8.2.10 chạy thật ở 127.0.0.1:56379, xác thực và giới hạn bộ nhớ 128 MB. Dùng StackExchange.Redis qua singleton, timeout hữu hạn và coalescing giới hạn bộ nhớ. Không cache token/quyền, không dùng Redis để xác nhận/chốt nghiệp vụ. Bản cập nhật không tạo dữ liệu nghiệp vụ giả.

Đã qua 77 kiểm thử gồm 13 unit, 41 integration/browser trên PostgreSQL/Redis test riêng, 20 Angular và 3 Python. Kiểm tra trực tiếp bản dev: có cache hit, tắt Redis vẫn trả dữ liệu PostgreSQL, bật lại tự phục hồi không restart API. Giữ 4.402 hồ sơ công khai/7 tài khoản/7 grant; đã backup trước/sau migration và khôi phục thử.
