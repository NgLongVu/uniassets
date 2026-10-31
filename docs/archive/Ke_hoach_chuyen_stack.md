> Cập nhật 31/10/2026: người dùng đã chọn SQL Server thay PostgreSQL. Hướng dẫn hiện hành: [SQL Server](../docs/SQL_Server_dotnet.md). Các mục PostgreSQL bên dưới mô tả giai đoạn trước; không dùng để cấu hình bản hiện tại.

# Kế hoạch chuyển UniAssets sang .NET, Angular, PostgreSQL và Redis

Ngày lập: 29/10/2026. Cập nhật 30/10/2026: đã có API/giao diện tài khoản, cơ cấu/phòng, tài sản, bàn giao, sửa chữa, kiểm kê/ảnh và báo cáo Excel; còn chuyển dữ liệu SQL Server, Redis/đo tải và phát hành production. Quyết định đã chốt: RESTful API + JWT theo yêu cầu người dùng. Phạm vi/kiểm chứng/giới hạn: [Tiến độ triển khai](../docs/Tien_do_dotnet.md).

Tiến độ và cách chạy thực tế: [Hướng dẫn .NET/Angular](../docs/Phat_trien_dotnet.md). Bảng dưới là kế hoạch gốc; trạng thái thực tế và các quyết định triển khai được cập nhật trong tài liệu tiến độ.

## 1. Bộ công nghệ đề xuất

| Phần | Lựa chọn | Mục đích |
|---|---|---|
| Backend | ASP.NET Core 10 trên .NET 10 LTS, C#, RESTful API `/api/v1` | API, xác thực, kiểm tra quyền và điều phối nghiệp vụ |
| Dữ liệu | SQL Server, EF Core 10, EF Core SQL Server EF provider 10 | Lưu dữ liệu chuẩn, migration, transaction và constraint |
| Frontend | Angular 22, TypeScript theo compatibility matrix, RxJS 7 | Giao diện theo feature, typed forms, signals và HTTP |
| UI | Angular Material cùng major Angular + SCSS/design tokens | Form, dialog, bảng, phân trang, bàn phím; tùy chỉnh theo giao diện UniAssets |
| Auth | ASP.NET Core Identity + máy chủ OAuth2/OIDC + JWT Bearer | Identity quản lý tài khoản/hash; Authorization Code + PKCE cấp token; API xác thực JWT |
| Quyền | Policy/resource authorization và bảng grant theo role/đơn vị | Quyền hành động + scope + ownership + trạng thái |
| Phiên | Bản ghi phiên trong PostgreSQL, kiểm tra trạng thái/version mỗi request | Logout, khóa tài khoản, đổi mật khẩu/quyền có hiệu lực ngay |
| Cache | Redis qua StackExchange.Redis, tích hợp sau nghiệp vụ | Cache có scope, TTL và invalidation; DB vẫn quyết định quyền/ghi |
| Ảnh | File storage ngoài webroot + metadata PostgreSQL | Giữ minh chứng và lịch sử, endpoint đọc có phân quyền |
| Excel | Chọn thư viện xuất XLSX tương thích .NET sau khi kiểm tra giấy phép và bảo trì | Excel thật, tiếng Việt, bộ lọc và quyền giống báo cáo |
| Backend test | xUnit + WebApplicationFactory + Testcontainers PostgreSQL/Redis | Domain test và integration test với dịch vụ thật |
| Frontend test | Test runner Angular CLI hỗ trợ + Playwright | Form, routing và E2E trình duyệt |
| Local/deploy | Docker Compose cho PostgreSQL/Redis; cấu hình riêng dev/test/prod | Môi trường lặp lại được, volume dữ liệu và health check |

Node.js chỉ phục vụ toolchain Angular trong ứng dụng mới. Chọn Node 24 với patch thỏa Angular 22 (tối thiểu 24.15.0); không chọn Node/TypeScript tùy ý. Khóa SDK, package và image/digest đã kiểm chứng khi dựng nền; không dùng tag `latest` cho bản triển khai.

Nguồn đã kiểm tra: [.NET support](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core) (.NET 10 LTS đến 11/2028), [Angular compatibility](https://angular.dev/reference/versions) (Angular 22, Node và TypeScript), [EF Core SQL Server 10](https://www.npgsql.org/efcore/release-notes/10.0.html), [PostgreSQL versioning](https://www.postgresql.org/support/versioning/) (SQL Server còn hỗ trợ), [Redis .NET client](https://redis.io/docs/latest/develop/clients/dotnet/). Các thư viện phụ phải kiểm tra tương thích và giấy phép khi cài, không xem bảng đề xuất là dependency lockfile.

## 2. Kiến trúc phù hợp quy mô dự án

Một backend chia module nghiệp vụ, một ứng dụng Angular và một PostgreSQL; Redis là dịch vụ cache riêng. Chưa cần microservices, message broker, CQRS framework hoặc generic repository bọc mọi thao tác EF Core.

Luồng chính: Angular → HTTPS/API → xác thực → kiểm tra quyền/scope → application service → domain → transaction PostgreSQL → phản hồi. Redis chỉ tham gia các truy vấn đã được chọn cache; ảnh đọc qua API có quyền.

Đề xuất cấu trúc code mới trong cùng dự án, giữ code cũ làm đối chiếu trong lúc chuyển đổi:

```text
src/
  UniAssets.Api/               HTTP, auth, policy handler, ProblemDetails
  UniAssets.Application/       Use case, DTO, permission/scope contract
  UniAssets.Domain/            Entity, trạng thái, bất biến nghiệp vụ
  UniAssets.Infrastructure/    EF Core, Identity, Redis, file storage
web/                          Angular theo feature
tests/
  UniAssets.UnitTests/
  UniAssets.IntegrationTests/
  e2e/
deploy/                       Compose và cấu hình triển khai
tools/migration/              Công cụ chuyển dữ liệu cũ
```

Domain không phụ thuộc EF/HTTP/Redis. Application không tham chiếu Infrastructure; Api ghép DI. Dùng EF Core trực tiếp trong lớp infrastructure/application implementation phù hợp, không rải truy vấn DB vào controller hoặc component.

Production ưu tiên Angular/API cùng origin để đơn giản triển khai; môi trường dev dùng Angular proxy cho `/api`. API nghiệp vụ nhận JWT trong Authorization header. Máy chủ OAuth2/OIDC có thể tích hợp cùng backend bằng thư viện chuẩn; chọn thư viện và phiên bản tương thích ở giai đoạn nền. Bí mật và khóa ký chỉ nằm phía server; Angular là public client, không có client secret.

## 3. Chốt nghiệp vụ trước từng module

- Cấp quyền theo từng grant role + đơn vị + all/self/subtree; một tài khoản có nhiều grant.
- Không dùng role đầu tiên; read không kéo theo write; scope kiểm kê self không tự mở rộng thành subtree.
- Đơn vị tài sản độc lập đơn vị phòng; chưa có phòng vẫn lọc quyền đúng.
- Manager không tác động bảo mật admin hoặc tự nâng quyền. Đặt lại mật khẩu/khóa/cấp role là các hành động riêng.
- Giảng viên chỉ truy cập báo hỏng của mình; kỹ thuật viên chỉ xử lý công việc được giao.
- Chốt bảng chuyển trạng thái sửa chữa; done/rejected không mở lại qua API tiến độ.
- Bàn giao pending chỉ xác nhận hoặc hủy một lần; chỉnh đích phiếu đã xác nhận là nghiệp vụ điều chỉnh có quyền riêng, không dùng PUT thường để vượt bước nhận.
- Kiểm kê đủ, khớp và hết chênh lệch mới chốt; sau chốt khóa kết quả/ảnh. Đồng bộ giữ ID và lịch sử dòng.
- Báo cáo sửa chữa tính cả sự cố phòng theo phạm vi; chốt rõ chi phí đang ghi nhận và chi phí đã xác nhận trước thiết kế chỉ số.
- Quyền roles.manage/permissions.manage phải có chức năng được kiểm tra tương ứng nếu giữ trong danh mục. Không tự thêm endpoint cấu hình quyền mà thiếu kiểm tra nâng quyền.

Tham chiếu chi tiết: [skill nghiệp vụ](skills/uniassets-domain/SKILL.md). Phân biệt quy tắc đã thống nhất với quyết định mới cần ghi lại trong tài liệu module trước code.

## 4. Thứ tự triển khai và nghiệm thu

Mỗi giai đoạn chia thành các chức năng nhỏ có thể chạy, review, kiểm thử và commit độc lập. Hoàn thành API và màn hình của chức năng trước khi chuyển sang chức năng tiếp theo, thay vì dồn toàn bộ UI tới cuối.

| Giai đoạn | Việc triển khai | Tiêu chí nghiệm thu |
|---|---|---|
| 0. Chuẩn bị | Kiểm tra Git/SDK/Node/Docker; chốt contract API, scope và mapping dữ liệu; ghi baseline | Có môi trường và bảng phân quyền; biết phần nào giữ/sửa; không thay DB thật |
| 1. Nền dự án | Solution .NET, Angular shell, Compose DB/cache, config, ProblemDetails, logging, health, OpenAPI, test harness | Backend/frontend build được; DB test riêng; API thật gọi từ Angular; secret không lộ |
| 2. Tài khoản và quyền | Identity, OIDC Code + PKCE, JWT, refresh rotation, logout/me, user CRUD theo quyền, role/grant và quản lý cấu hình quyền được giữ | Manager không chiếm admin; role/scope đúng trên API; token sai/hết hạn và refresh dùng lại bị từ chối; thu hồi phiên/quyền có hiệu lực request sau |
| 3. Cơ cấu và tài sản | Cây đơn vị, phòng, danh mục tài sản, filter/page/sort, tình trạng/lịch sử và UI tương ứng | Không chu trình; không phát sinh quyền từ phòng dùng chung; chưa bố trí phòng vẫn đúng scope |
| 4. Bàn giao | Lập/sửa pending, nhận/hủy, audit, concurrency; UI trạng thái và xử lý 409 | Nhận/hủy đồng thời chỉ một thành công; tài sản và phiếu luôn khớp; không xác nhận lặp |
| 5. Sửa chữa | Gửi sự cố, phân công, tiến độ, trả lại, xác nhận, chi phí và đồng bộ tài sản | Ownership đúng; trạng thái đúng; không mở lại done; sự cố phòng được lưu/xem hợp lệ |
| 6. Kiểm kê và ảnh | Tạo snapshot, ghi nháp, sync, upload/đọc/gỡ ảnh theo quyền, chốt và lịch sử | Không ghi dở khi lỗi; không chốt snapshot cũ; không mở đợt trùng; ảnh/kết quả sau chốt bị khóa |
| 7. Báo cáo | Summary, danh sách và XLSX/CSV từ query chung; chart và trạng thái lỗi | Đối chiếu cùng filter/scope ra tổng đúng; không bỏ sự cố phòng hoặc tính chi phí trùng |
| 8. Redis và hiệu năng | Đo query; sửa index/N+1; thêm cache danh mục/tổng hợp có lợi ích; invalidation sau commit | Tách scope, không trả số liệu cũ như mới; cache lỗi không cấp quyền sai; có số đo trước/sau |
| 9. Chuyển dữ liệu và phát hành | Import thử, đối chiếu, backup/restore, E2E thật và đóng gói | Không mất ID/quan hệ/ảnh; tổng dữ liệu đúng; có kế hoạch dừng ghi/cutover/khôi phục |

## 5. Thiết kế kỹ thuật bắt buộc

### Dữ liệu và cạnh tranh cập nhật

- Identity quản lý thông tin xác thực; role-permission và scope grant là mô hình riêng được tích hợp có chủ đích, không lấy Identity role toàn cục để thay scope theo đơn vị.
- PostgreSQL có FK/CHECK/UNIQUE; tiền dùng numeric; thời điểm dùng timestamptz; ngày mua/bảo hành dùng date.
- Version token ứng dụng cho sửa hồ sơ/phiếu. Dùng khóa DB hoặc update có điều kiện và kiểm tra affected rows cho xác nhận/hủy/chốt.
- Cùng một giao thức khóa được áp dụng cho mọi đường ghi tác động tài sản/vị trí và kiểm kê. Khóa ổn định theo ID, xét cả thay đổi danh sách trong phòng; chỉ khóa header kiểm kê không đủ ngăn tài sản chuyển phòng.
- Phiếu, tài sản, lịch sử và audit thành công lưu cùng transaction. Không dùng distributed lock Redis thay tính toàn vẹn PostgreSQL.

### Xác thực và API

- API nghiệp vụ dùng RESTful `/api/v1`, JSON, HTTP method/status đúng ngữ nghĩa; command như xác nhận/chốt dùng POST trên tài nguyên tương ứng. Xác thực bằng `Authorization: Bearer <access_token>` qua middleware JwtBearer.
- Dùng máy chủ OAuth2/OIDC và Authorization Code + PKCE với thư viện chuẩn. Identity quản lý tài khoản/hash, không tự biến endpoint login username/password thành cơ chế phát JWT riêng. Angular dùng OIDC client được duy trì, kiểm tra state/nonce/redirect URI theo flow; không có client secret trong frontend.
- Access token là JWT thời hạn ngắn, mặc định đề xuất 10 phút, cấu hình được. API kiểm tra chữ ký, thuật toán cho phép, issuer, audience, expiry; có định danh user/phiên và version cần thiết để thu hồi. Dùng khóa bất đối xứng phía server, có kế hoạch xoay khóa; JWT không chứa mật khẩu hoặc dữ liệu nhạy cảm.
- Refresh token do máy chủ OAuth2/OIDC quản lý với rotation và phát hiện reuse. Token cũ chỉ dùng một lần; reuse thu hồi token family/phiên liên quan. Lưu hash hoặc reference được thư viện bảo vệ thay vì token thuần trong DB; quy định cả hạn tuyệt đối và hạn không hoạt động.
- Angular giữ access/refresh token trong bộ nhớ, không localStorage/sessionStorage; interceptor chỉ gửi Bearer tới API được allowlist. Khi reload mất token, thực hiện lại Code + PKCE qua phiên đăng nhập OIDC còn hiệu lực; không dùng iframe silent login như điều kiện bắt buộc để hệ thống hoạt động.
- Cookie HttpOnly/Secure có thể phục vụ phiên đăng nhập tại máy chủ OIDC, kèm bảo vệ CSRF tương ứng; API nghiệp vụ không nhận cookie làm phương thức xác thực thay JWT. Các endpoint cookie-based vẫn phải kiểm tra CSRF; dùng JWT không có nghĩa bỏ CSRF cho mọi endpoint.
- Sau xác thực JWT, kiểm tra phiên thu hồi, tài khoản, security version và quyền/scope hiện hành tại PostgreSQL ở mỗi request. Logout/khóa/đổi mật khẩu thu hồi phiên/token family; thay đổi quyền áp dụng ngay ở request tiếp theo. JWT chỉ kiểm tra chữ ký/hạn chưa đủ để đạt yêu cầu này; thiết kế có kiểm tra trạng thái phía server.
- Refresh đồng thời ở Angular dùng một luồng chung; không tự retry mutation chưa idempotent sau 401. Khi refresh thất bại, kết thúc phiên phía UI, xóa state nhạy cảm và yêu cầu đăng nhập lại. Logout phải thu hồi phía server rồi xóa token/state phía client, xử lý rõ khi server mất kết nối.
- API trả DTO, validation và ProblemDetails; 409 có mã lỗi xung đột để UI tải lại/đối chiếu. Không trả 503 cho mọi lỗi constraint SQL.
- Phân trang mặc định có giới hạn; sort theo allowlist; scope trước filter/count/export. Sinh type/client Angular từ OpenAPI khi contract ổn định.

### Frontend và cache

- Angular standalone, signals/computed, typed reactive forms, route theo feature, RxJS hủy request cũ khi đổi filter; không cần NgRx ở giai đoạn đầu.
- Angular Material dùng một hệ theme, giữ màu và tác vụ quen thuộc từ UniAssets; SCSS/design tokens cho phần tùy chỉnh. Bốn trạng thái loading/empty/error/ready và thao tác bàn phím phải có.
- Redis cache key gồm môi trường, loại dữ liệu, scope/principal, filter và generation/version cần thiết. Có TTL, invalidation sau DB commit và xử lý race đọc cũ ghi cache lại.
- Cache quyền/phiên chưa nằm trong giai đoạn đầu. Nếu bổ sung distributed rate limit hoặc session cache sau này, phải có chính sách khi Redis lỗi và test thu hồi tức thì; không mặc định fail-open.
- File ảnh lưu ngoài webroot, tên server sinh; kiểm tra loại/kích thước/chữ ký, quyền endpoint và quy trình bù khi ghi file/DB lỗi. Backup DB phải đi kèm ảnh.

## 6. Kiểm thử, review và commit

- Unit test quyết định quyền và chuyển trạng thái. Integration test trên PostgreSQL thật cho constraint, rollback, race và API; Redis thật cho cache/TTL/invalidation khi triển khai cache.
- Test âm cho từng role/scope trên API trực tiếp; không chỉ xác minh nút ẩn trên UI. Test nhiều role có scope khác nhau, cấp lại quyền và khóa user khi đang có phiên. Test JWT sai chữ ký/issuer/audience/hết hạn, PKCE/redirect không hợp lệ, refresh rotation/reuse/đồng thời, logout và thu hồi access token còn hạn; không log token vào kết quả test.
- Playwright dùng API thật cho các luồng chính; mock riêng kiểm tra UI khi server lỗi/phản hồi trễ. Kiểm tra responsive, tiếng Việt, form dài, empty và 409.
- Đo hiệu năng trên dataset được ghi rõ; lấy baseline rồi đặt mục tiêu phản hồi theo cấu hình máy và tải đại diện. Không cam kết số ms/đồng thời khi chưa đo.
- Mỗi chức năng: code → đọc lại diff/logic → test phù hợp → sửa lỗi → commit tiêu đề tiếng Việt → bàn giao với bằng chứng kiểm tra.
- Áp dụng [luật commit](01-luat-git-commit.md) và [luật review logic](02-luat-kiem-tra-logic.md). Hiện thư mục dự án chưa là Git repository; không tự khởi tạo hoặc giả báo commit. Cần thiết lập repository trước khi bắt đầu chu kỳ commit code.

## 7. Chuyển dữ liệu an toàn

- Giữ backend/frontend cũ trong thời gian phát triển bản mới; không chạy lại script seed có thể reset tài khoản.
- SQL Server hiện chưa kết nối được trong phiên review trước. Kiểm tra lại kết nối/schema thật trước lập migration dữ liệu; mã schema trên đĩa có thể khác DB đang dùng.
- Import trên DB mới cô lập; giữ mã nghiệp vụ, ánh xạ khóa và thứ tự FK. Ghi lỗi theo dòng, cho chạy lại có kiểm soát; không import quyền từ localStorage.
- Hash scrypt cũ không chuyển trực tiếp thành hash Identity. Chọn verifier chuyển tiếp chỉ khi có thư viện tương thích đã kiểm chứng, rehash sau login; nếu không, dùng reset mật khẩu. Không dùng cột mật khẩu thuần để di chuyển.
- Đối chiếu số bản ghi, quan hệ, role/scope, trạng thái, tổng giá trị/chi phí và hash file ảnh. Phiên cũ hết hiệu lực khi cutover.
- Diễn tập backup/restore; tạm dừng ghi trước lượt import cuối; không tự dual-write hai DB. Cutover và dữ liệu thật chỉ thay đổi khi có yêu cầu triển khai.

## 8. Bước code đầu tiên khi triển khai được yêu cầu

Hoàn thành giai đoạn 0–1: xác nhận Git và môi trường; dựng solution .NET/Angular, PostgreSQL/Redis local, API health/ProblemDetails/OpenAPI và test harness. Sau khi chạy được, triển khai ngay một lát cắt đăng nhập OIDC Code + PKCE → gọi me bằng JWT → refresh rotation → logout/thu hồi phiên → giao diện tương ứng, kèm test và commit tiếng Việt.

Nguồn xác thực: [JWT Bearer trong ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/configure-jwt-bearer-authentication?view=aspnetcore-10.0). Lựa chọn thời hạn 10 phút và kiểm tra phiên ở mỗi request là thiết kế đề xuất cho UniAssets, không phải mặc định bắt buộc của JWT.

Lần lập kế hoạch ban đầu không thay ứng dụng. Sau khi người dùng yêu cầu bắt đầu, nền .NET/Angular và PostgreSQL phát triển riêng đã được tạo; chưa khởi tạo Git hoặc chuyển dữ liệu SQL Server thật.
