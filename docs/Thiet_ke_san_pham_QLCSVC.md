# Thiết kế sản phẩm quản lý cơ sở vật chất trường đại học

Phiên bản 1.3 · Ngày 21/10/2026

Tài liệu xác định hướng phát triển website quản lý cơ sở vật chất và thiết bị của một trường đại học, phục vụ việc thống nhất phạm vi đồ án trước khi thiết kế giao diện, cơ sở dữ liệu và lập trình. Phiên bản đầu tập trung quản lý tài sản theo phòng, theo dõi bàn giao và điều chuyển, xử lý báo hỏng, kiểm kê và thống kê.

## 1 Mục tiêu sản phẩm

Hệ thống giúp cán bộ quản lý trả lời các câu hỏi: Trường có những tài sản nào? Tài sản đang ở đâu, do đơn vị nào phụ trách? Tình trạng hiện tại ra sao? Đã được điều chuyển, sửa chữa và kiểm kê như thế nào?

Các mục tiêu chính:

- Tập trung thông tin phòng và tài sản vào một hệ thống dễ tra cứu.
- Ghi nhận trách nhiệm quản lý và lịch sử sử dụng, điều chuyển tài sản.
- Kết nối người báo hỏng với cán bộ quản lý và nhân viên kỹ thuật.
- Hỗ trợ đối chiếu tài sản thực tế, phát hiện chênh lệch và lập báo cáo.

## 2 Phạm vi phiên bản đầu

Xây dựng website cho một trường đại học, có nhiều tòa nhà, phòng và khoa hoặc đơn vị. Người dùng truy cập bằng trình duyệt, đăng nhập và sử dụng các chức năng theo quyền được cấp.

Phiên bản đầu gồm 8 nhóm: tài khoản và phân quyền; cơ cấu đơn vị; phòng và địa điểm; tài sản; bàn giao và điều chuyển; báo hỏng và sửa chữa; kiểm kê; thống kê và báo cáo. Việc ghi nhận tài sản mới thực hiện trực tiếp trong hồ sơ tài sản, chưa xây dựng quy trình mua sắm riêng.

Các chức năng mở rộng sau gồm đặt phòng, mượn trả thiết bị, bảo trì định kỳ, thanh lý, quét mã QR và thông báo tự động. Nghiệp vụ kế toán, khấu hao và tích hợp hệ thống khác chưa thuộc phạm vi phiên bản đầu.

## 3 Người dùng và trách nhiệm

| Vai trò | Trách nhiệm chính |
| --- | --- |
| Quản trị viên | Quản lý tài khoản, vai trò, khóa hoặc mở tài khoản và danh mục dùng chung. |
| Cán bộ quản lý cơ sở vật chất | Tiếp nhận tài sản mua mới vào hệ thống (mặc định tại Phòng Quản trị cơ sở vật chất), sửa, xóa hồ sơ thiết bị theo điều kiện nghiệp vụ và cập nhật trạng thái; bàn giao tài sản xuống khoa và phòng chức năng; quản lý phòng, bàn giao, điều chuyển; tiếp nhận báo hỏng, phân công sửa chữa, ký biên bản giao thiết bị đi sửa và nhận lại thiết bị kèm biên bản trả sau sửa (ai giao đi sửa thì người đó nhận lại); tổ chức kiểm kê và xem báo cáo. |
| Trưởng khoa | Xem toàn bộ tài sản do khoa và các bộ môn, trung tâm, đơn vị con trực thuộc quản lý; xác nhận tài sản trường giao cho khoa và lập phiếu giao tiếp xuống bộ môn, trung tâm trực thuộc; lọc theo đơn vị và phòng; xem báo cáo, kết quả kiểm kê. |
| Cán bộ bộ môn hoặc đơn vị | Nhận tài sản qua phiếu bàn giao, không tự thêm, sửa hồ sơ hoặc xóa tài sản; cập nhật tình trạng, điều chuyển, báo hỏng và đề nghị thanh lý trong cây đơn vị được cấp quyền; không được thao tác với tài sản của bộ môn khác chỉ vì đặt chung phòng. |
| Người kiểm kê khoa | Lập đợt kiểm kê theo phòng trong phạm vi khoa, ghi chính xác từng mã thiết bị, vị trí và tình trạng thực tế, lưu minh chứng và lịch sử; chỉ chốt khi đã đối chiếu khớp. |
| Nhân viên kỹ thuật | Xem công việc được giao, cập nhật tiến độ, kết quả và chi phí sửa chữa. |
| Giảng viên | Xem thiết bị trong đơn vị được cấp quyền; gửi và theo dõi báo hỏng. Không có quyền lập, sửa, xóa hoặc xem phiếu bàn giao. |

Giảng viên không được bàn giao tài sản; phiếu bàn giao do cán bộ quản lý, trưởng khoa hoặc cán bộ bộ môn lập và đơn vị nhận xác nhận. Tài sản mua về phải được cán bộ quản lý nhập vào hệ thống trước rồi bàn giao đi từng cấp: Phòng Quản trị cơ sở vật chất giao cho khoa hoặc phòng chức năng, khoa giao cho bộ môn hoặc trung tâm trực thuộc, bộ môn xếp thiết bị vào phòng của mình. Mỗi phiếu chỉ giao xuống đúng một cấp; không giao vượt cấp xuống đơn vị nhỏ hơn. Được điều chuyển giữa các đơn vị cùng cấp hoặc trả tài sản lên cấp trên. Máy chủ kiểm tra quy tắc này, giao diện chỉ gợi ý đơn vị và phòng hợp lệ. Đơn vị nhận xác nhận thì tài sản mới đổi đơn vị và phòng. Quyền thêm, sửa hồ sơ hoặc xóa thiết bị thuộc cán bộ quản lý trong phạm vi được giao.

Quyền truy cập phải được kiểm tra ở máy chủ và thể hiện đúng trên giao diện. Người gửi báo hỏng chỉ được theo dõi yêu cầu của mình; nhân viên kỹ thuật chỉ cập nhật công việc được phân công. Cán bộ quản lý xác nhận kết quả sửa chữa và cập nhật trạng thái thiết bị. Dữ liệu tài sản đầy đủ và báo cáo quản trị do cán bộ được cấp quyền truy cập.

## 4 Chức năng chính

### Thao tác cơ bản và điều kiện sửa xóa

Trong demo, cán bộ quản lý toàn trường và quản trị viên truy cập được toàn bộ phần quản lý và tài khoản. Trưởng khoa giữ quyền xem toàn khoa; cán bộ bộ môn thao tác trong cây đơn vị của mình. Các nút phải có nhãn rõ ràng, và giao diện phải giải thích khi một vai trò chỉ có quyền xem.

Danh mục đơn vị, phòng, thiết bị và tài khoản đều có thêm, sửa, xóa theo điều kiện liên kết. Phiếu bàn giao đang chờ xác nhận có thể sửa và xóa; phiếu đã xác nhận hoặc hủy được giữ lịch sử. Báo hỏng mới gửi có thể sửa mô tả và xóa; sau tiếp nhận chỉ cập nhật qua quy trình xử lý. Đợt kiểm kê chưa chốt có thể sửa tên và người kiểm kê; chỉ xóa khi chưa có ghi nhận thực tế hoặc lịch sử. Kết quả kiểm kê đã chốt được khóa. Tổng quan và báo cáo là số liệu tổng hợp từ dữ liệu nguồn, không có thao tác sửa trực tiếp các con số.

### Cơ cấu đơn vị và phạm vi tài sản

Trường có khoa, phòng ban và trung tâm trực thuộc. Khoa có thể có bộ môn, trung tâm hoặc đơn vị con. Mỗi đơn vị có tối đa một đơn vị cha; không cho phép quan hệ vòng lặp.

Một đơn vị quản lý nhiều thiết bị; mỗi thiết bị có một đơn vị quản lý chính. Phòng vật lý có một đơn vị phụ trách chính và có thể chứa nhiều thiết bị của các đơn vị khác nhau. Đơn vị quản lý thiết bị được lưu độc lập với đơn vị phụ trách phòng.

Trưởng khoa xem toàn bộ thiết bị của khoa và cây đơn vị trực thuộc, kể cả thiết bị chưa bố trí phòng hoặc đặt ngoài phòng do khoa phụ trách. Sau khi xác định phạm vi được phép xem, hệ thống mới lọc theo phòng. Đặt chung phòng không phát sinh quyền xem hay quyền bàn giao tài sản của đơn vị khác. Phòng ban là đơn vị tổ chức; phòng học, phòng máy và phòng thí nghiệm là địa điểm vật lý.

Các lớp dữ liệu chính:

```mermaid
classDiagram
    class DonVi {
        id
        name
        type
        parentId
    }
    class Phong {
        id
        name
        unitId
    }
    class ThietBi {
        id
        name
        unitId
        room
        status
    }
    DonVi "0..1" --> "0..*" DonVi : cha va con
    DonVi "1" --> "0..*" ThietBi : quan ly
    DonVi "1" --> "0..*" Phong : phu trach chinh
    Phong "0..1" --> "0..*" ThietBi : vi tri hien tai
```

### 4.1 Tài khoản và phân quyền

Đăng nhập, đăng xuất, đổi mật khẩu; tạo và cập nhật tài khoản; gán vai trò và khóa tài khoản. Phiên bản đầu sử dụng tài khoản do quản trị viên cấp, chưa cần đăng ký công khai.

### 4.2 Phòng và địa điểm

Thêm, sửa, xóa và tra cứu tòa nhà, tầng và phòng; lưu mã phòng, tên, loại phòng, sức chứa, đơn vị phụ trách và trạng thái sử dụng. Chỉ cho phép xóa địa điểm chưa được sử dụng trong hồ sơ tài sản hoặc lịch sử nghiệp vụ; địa điểm đã có liên kết được chuyển sang ngừng sử dụng. Từ trang chi tiết phòng có thể xem danh sách tài sản đang được bố trí tại đó.

### 4.3 Tài sản và thiết bị

Các chức năng cơ bản bắt buộc của cán bộ quản lý gồm:

- **Thêm thiết bị:** Tạo hồ sơ với mã duy nhất, tên, loại, vị trí nếu có, đơn vị phụ trách và trạng thái ban đầu.
- **Sửa thiết bị:** Cập nhật thông tin hồ sơ như tên, loại, thông tin mua sắm, bảo hành, hình ảnh và ghi chú. Thay đổi vị trí hoặc đơn vị đã bàn giao phải đi qua phiếu bàn giao hoặc điều chuyển.
- **Xóa thiết bị:** Có thao tác xóa và bước xác nhận. Chỉ xóa hẳn hồ sơ nhập nhầm chưa có bàn giao, điều chuyển, báo hỏng, sửa chữa hoặc kiểm kê; nếu đã có liên kết, hệ thống chặn xóa và giải thích lý do, cho phép chuyển sang ngừng sử dụng khi phù hợp.
- **Xem và tìm kiếm:** Xem danh sách, chi tiết; tìm kiếm và lọc theo mã, tên, loại, phòng, đơn vị hoặc trạng thái.
- **Cập nhật trạng thái:** Cán bộ quản lý cập nhật theo thực tế hoặc xác nhận kết quả nghiệp vụ, có lưu người thực hiện, thời điểm và lý do thay đổi.

Hồ sơ gồm mã tài sản, tên, loại, vị trí, đơn vị phụ trách, ngày mua, giá trị mua, thời hạn bảo hành, trạng thái và hình ảnh nếu có. Thông tin mua sắm có thể bổ sung sau khi tạo hồ sơ.

Các trạng thái thiết bị trong phiên bản đầu:

| Trạng thái | Ý nghĩa |
| --- | --- |
| Hoạt động tốt | Thiết bị có thể sử dụng bình thường. |
| Hỏng | Đã xác nhận thiết bị có lỗi và cần xử lý. |
| Đang sửa chữa | Thiết bị đang được sửa chữa, tạm thời không sẵn sàng sử dụng. |
| Ngừng sử dụng | Thiết bị được dừng khai thác; giữ hồ sơ và lịch sử để tra cứu. |

Trạng thái thiết bị được lưu riêng với vị trí và thông tin bàn giao. Gửi báo hỏng chưa tự động chuyển thiết bị sang hỏng; cán bộ quản lý cần xác minh. Sau sửa chữa, cán bộ xác nhận kết quả để chuyển sang hoạt động tốt, hỏng hoặc ngừng sử dụng theo thực tế. Khi có công việc sửa chữa đang mở, không được đặt thiết bị về hoạt động tốt trước khi xử lý và xác nhận công việc đó.

Để thống nhất cách xử lý trong đồ án, mỗi tài sản được theo dõi độc lập có một mã riêng. Ví dụ, ba máy chiếu có ba mã và ba hồ sơ. Quản lý theo lô hoặc số lượng đối với vật dụng đồng nhất là hướng mở rộng.

Trang chi tiết tập hợp thông tin hiện tại cùng lịch sử bàn giao, điều chuyển, sửa chữa và kiểm kê.

### 4.4 Bàn giao và điều chuyển

Lập phiếu bàn giao hoặc điều chuyển một hay nhiều tài sản, ghi địa điểm hoặc đơn vị nhận, người giao, người nhận, thời điểm và lý do. Phiếu điều chuyển thể hiện cả nơi đi và nơi đến.

Phiếu có trạng thái nháp, đã xác nhận hoặc đã hủy. Khi xác nhận, hệ thống cập nhật vị trí và đơn vị phụ trách của tài sản, đồng thời lưu lịch sử. Phiếu đã xác nhận không sửa trực tiếp; sai sót được xử lý bằng nghiệp vụ điều chỉnh có lưu vết.

### 4.5 Báo hỏng và sửa chữa

Người dùng chọn phòng, chọn thiết bị nếu xác định được, nhập mô tả và đính kèm hình ảnh. Cán bộ quản lý tiếp nhận, đánh giá và giao việc cho nhân viên kỹ thuật. Nhân viên cập nhật tiến độ, kết quả và chi phí; cán bộ xác nhận hoàn tất.

Luồng trạng thái dự kiến: mới gửi → đã tiếp nhận → đang xử lý → chờ xác nhận → hoàn tất. Yêu cầu không hợp lệ có thể bị từ chối kèm lý do. Một yêu cầu được hoàn tất không đồng nghĩa thiết bị đã hoạt động tốt; kết quả có thể là đã sửa được hoặc chưa thể sửa, và tình trạng tài sản phải phản ánh kết quả đó.

### 4.6 Kiểm kê

Tạo đợt kiểm kê theo phòng hoặc đơn vị, lưu danh sách tài sản tại thời điểm bắt đầu. Người kiểm kê ghi nhận tài sản có mặt, thiếu, sai vị trí hoặc hư hỏng; tài sản phát hiện ngoài danh sách được ghi riêng để xác minh.

Người kiểm kê của khoa phải ghi nhận thực tế từng mã thiết bị, phòng thực tế, tình trạng, minh chứng và ghi chú xác minh. Không được xác nhận hoàn tất khi còn thiết bị chưa kiểm, thiếu, sai vị trí, thiết bị thừa chưa xử lý hoặc tình trạng thực tế không khớp hồ sơ. Có thể lưu nháp đúng thực tế để cán bộ quản lý xác minh, xử lý hồ sơ theo nghiệp vụ rồi kiểm tra lại trước khi chốt. Mỗi lần ghi nhận được giữ trong lịch sử; kết quả đã chốt không được sửa trực tiếp. Hệ thống không tự xóa tài sản, đổi vị trí hoặc ép số liệu về khớp từ một ghi nhận kiểm kê. Phần mềm hỗ trợ kiểm tra tính nhất quán; người kiểm kê chịu trách nhiệm đối chiếu và ghi nhận đúng thực tế.

### 4.7 Thống kê và báo cáo

Trang tổng quan hiển thị số tài sản, số tài sản hỏng, yêu cầu sửa chữa đang mở và các đợt kiểm kê đang thực hiện. Báo cáo hỗ trợ lọc theo phòng, đơn vị, loại tài sản và thời gian khi phù hợp.

Các báo cáo chính gồm danh sách tài sản theo tình trạng, lịch sử điều chuyển, chi phí sửa chữa theo kỳ và kết quả kiểm kê. Ưu tiên xuất Excel trong phiên bản đầu; xuất PDF là phần mở rộng.

## 5 Luồng nghiệp vụ tiêu biểu

**Đưa tài sản vào quản lý:** Cán bộ tạo hồ sơ → lập và xác nhận bàn giao → hệ thống ghi nhận nơi sử dụng và đơn vị phụ trách → tài sản xuất hiện trong danh sách của phòng.

**Điều chuyển tài sản:** Chọn tài sản → chọn nơi nhận → lập phiếu → kiểm tra và xác nhận → cập nhật vị trí, đơn vị phụ trách và lịch sử.

**Xử lý báo hỏng:** Người dùng gửi yêu cầu → cán bộ tiếp nhận và phân công → kỹ thuật viên xử lý → cán bộ xác nhận kết quả → cập nhật tình trạng tài sản và thông báo kết quả trong trang yêu cầu.

**Kiểm kê tài sản:** Tạo đợt và chốt danh sách đối chiếu → ghi nhận thực tế → tổng hợp chênh lệch → xác minh và xác nhận → lưu báo cáo, thực hiện điều chỉnh cần thiết bằng nghiệp vụ tương ứng.

## 6 Định hướng giao diện và dữ liệu

Giao diện gồm trang đăng nhập và khu vực làm việc theo vai trò. Thanh điều hướng của cán bộ quản lý dự kiến có: Tổng quan, Phòng, Tài sản, Bàn giao và điều chuyển, Báo hỏng và sửa chữa, Kiểm kê, Báo cáo. Quản trị viên có thêm mục Tài khoản; người báo hỏng có màn hình gửi và theo dõi yêu cầu.

Các trang danh sách dùng chung cách bố trí: tìm kiếm, bộ lọc, bảng dữ liệu và nút thao tác theo quyền. Danh sách thiết bị của cán bộ quản lý phải có nút Thêm, Xem chi tiết, Sửa, Xóa và Cập nhật trạng thái; trạng thái hiển thị rõ ở từng dòng. Giảng viên không được hiển thị hoặc sử dụng các thao tác quản lý này. Trang chi tiết tài sản là điểm tra cứu trung tâm, cho phép xem vị trí, trạng thái và lịch sử liên quan.

Các nhóm dữ liệu chính gồm tài khoản và vai trò; đơn vị; tòa nhà và phòng; loại tài sản và tài sản; phiếu bàn giao hoặc điều chuyển; yêu cầu báo hỏng và công việc sửa chữa; đợt kiểm kê và kết quả từng tài sản. Một phòng có nhiều tài sản; một tài sản có nhiều bản ghi lịch sử.

Website được tổ chức thành giao diện, phần xử lý nghiệp vụ và cơ sở dữ liệu quan hệ. Công nghệ cụ thể sẽ chọn theo yêu cầu môn học và năng lực nhóm ở bước triển khai.

## 7 Quy tắc và yêu cầu chất lượng

- Mã tài sản và mã phòng phải duy nhất; dữ liệu bắt buộc phải được kiểm tra trước khi lưu.
- Vị trí mới chỉ có hiệu lực khi phiếu bàn giao hoặc điều chuyển được xác nhận. Tài sản chưa bàn giao cần được hiển thị rõ.
- Tình trạng tài sản tách biệt với trạng thái yêu cầu sửa chữa và kết quả kiểm kê để tránh nhầm lẫn.
- Không xóa trực tiếp hồ sơ đã phát sinh giao dịch; sử dụng trạng thái ngừng sử dụng và lưu lịch sử.
- Lưu người thực hiện và thời điểm cho các thay đổi nghiệp vụ quan trọng; xác nhận phiếu và cập nhật tài sản phải thành công cùng nhau.
- Mật khẩu được lưu bằng hàm băm phù hợp; kiểm tra quyền ở máy chủ và giới hạn loại, kích thước ảnh tải lên.
- Giao diện dùng tiếng Việt, thông báo lỗi rõ ràng, sử dụng được trên máy tính và các màn hình nhỏ cho việc báo hỏng.
- Có cách sao lưu và khôi phục cơ sở dữ liệu phục vụ vận hành và trình diễn đồ án.

## 8 Thứ tự triển khai và tiêu chí hoàn thành

| Giai đoạn | Kết quả cần đạt |
| --- | --- |
| 1 Nền tảng | Hoàn thành đăng nhập, phân quyền, đơn vị, phòng và hồ sơ tài sản; tra cứu được tài sản theo phòng. |
| 2 Nghiệp vụ | Thực hiện được bàn giao, điều chuyển, báo hỏng và sửa chữa xuyên suốt; xem lại được lịch sử. |
| 3 Hoàn thiện | Có kiểm kê, tổng quan, báo cáo và xuất Excel; kiểm tra quyền, dữ liệu và các luồng trình diễn. |

Phiên bản đầu được xem là hoàn thành khi có thể trình diễn chuỗi nghiệp vụ: tạo tài sản → bàn giao cho phòng A → điều chuyển sang phòng B → báo hỏng và xử lý → kiểm kê → xem báo cáo. Trong toàn bộ chuỗi, vị trí, trạng thái, người phụ trách và lịch sử phải nhất quán.

Các kiểm tra bắt buộc gồm: cán bộ thêm và sửa thiết bị trong phạm vi được giao; xóa được hồ sơ nhập nhầm chưa có liên kết và bị chặn khi hồ sơ đã có lịch sử; lọc theo đơn vị, phòng và trạng thái. Trưởng khoa xem đủ tài sản của khoa, bộ môn và trung tâm trực thuộc nhưng không thấy tài sản khoa khác đặt chung phòng. Giảng viên bị từ chối khi lập, sửa, xóa hoặc xem phiếu bàn giao; hồ sơ thiết bị chỉ đổi khi cán bộ có quyền xác nhận. Kiểm kê bị chặn chốt nếu còn chênh lệch; lịch sử phải giữ nguyên ghi nhận thực tế trước và sau xác minh.

Bước thiết kế tiếp theo là xây dựng sơ đồ ca sử dụng theo vai trò, sơ đồ quan hệ dữ liệu và bản phác thảo các màn hình chính dựa trên phạm vi này.
