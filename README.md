# UniAssets — Hệ thống Quản lý Tài sản & Cơ sở vật chất Trường Đại học

Ứng dụng quản lý vòng đời tài sản, cơ cấu đơn vị/phòng học, bàn giao luân chuyển, sửa chữa, kiểm kê, thanh lý và báo cáo dành cho trường đại học.

## Công nghệ sử dụng

- **Backend:** .NET 10 (ASP.NET Core RESTful API, Clean Architecture, EF Core)
- **Frontend:** Angular 22 (Standalone Components, SCSS)
- **Cơ sở dữ liệu & Cache:** SQL Server (LocalDB / SQL Server Express / Developer) + Redis *(tùy chọn, tự động đọc trực tiếp SQL Server khi tắt cache)*
- **Xác thực & Phân quyền:** OAuth2 / OpenID Connect (Authorization Code + PKCE với OpenIddict) + JWT Bearer, phân quyền đa cấp theo `Vai trò + Đơn vị + Phạm vi (All / Self / Subtree)`

## Cấu trúc mã nguồn

```text
├── src/
│   ├── UniAssets.Domain/                 # Thực thể nghiệp vụ và quy tắc phân quyền cốt lõi
│   ├── UniAssets.Application/            # Hợp đồng dịch vụ (Interfaces) và DTO
│   ├── UniAssets.Infrastructure/         # EF Core DbContext, xử lý nghiệp vụ, khóa giao dịch & Redis cache
│   ├── UniAssets.SqlServer.Migrations/   # EF Core Migrations cho SQL Server
│   └── UniAssets.Api/                    # REST Controllers, OIDC Server và bộ khởi tạo dữ liệu mẫu
├── web/                                  # Ứng dụng giao diện Angular 22
└── UniAssets.sln                         # Visual Studio / .NET Solution
```

## Yêu cầu môi trường

- **.NET 10 SDK** (`>= 10.0`)
- **Node.js** (`>= 24.15`) & **npm** (`>= 11`)
- **SQL Server** (SQL Server Express LocalDB `(localdb)\MSSQLLocalDB` có sẵn khi cài Visual Studio/SQL Server Express, hoặc SQL Server riêng)

## Hướng dẫn cài đặt và chạy dự án

### 1. Cấu hình chuỗi kết nối (nếu không dùng LocalDB mặc định)

Mặc định môi trường Development kết nối tới `(localdb)\MSSQLLocalDB` trong file `src/UniAssets.Api/appsettings.Development.json`:

```json
{
  "ConnectionStrings": {
    "Main": "Server=(localdb)\\MSSQLLocalDB;Database=UniAssets;Integrated Security=true;TrustServerCertificate=true"
  }
}
```

Nếu bạn dùng SQL Server Express (ví dụ `localhost\SQLEXPRESS`) hoặc tài khoản `sa`, hãy chỉnh lại `ConnectionStrings:Main` tương ứng trước khi chạy bước 2.

### 2. Khởi tạo Database và nạp dữ liệu mẫu

Mở terminal tại thư mục gốc dự án, khôi phục thư viện và chạy lệnh khởi tạo kèm gói dữ liệu mẫu (**4.468 tài sản, 25 đơn vị, 6 tòa nhà, 78 phòng, 4.396 phiếu bàn giao, 132 phiếu sửa chữa, 24 đợt kiểm kê**):

```bash
dotnet restore UniAssets.sln
dotnet run --project src/UniAssets.Api -- --seed-demo
```

> **Lưu ý:** Nếu chỉ muốn tạo cấu trúc bảng trống và tự tạo một tài khoản Quản trị viên đầu tiên (không nạp dữ liệu mẫu), dùng lệnh:
> ```bash
> dotnet run --project src/UniAssets.Api -- --init-admin --Bootstrap:Email="admin@uniassets.local" --Bootstrap:Password="MatKhauManh@123"
> ```

### 3. Chạy Backend API

```bash
dotnet run --project src/UniAssets.Api
```

API và máy chủ xác thực OIDC sẽ lắng nghe tại `http://127.0.0.1:5180`.

### 4. Chạy Frontend Angular

Mở một terminal mới tại thư mục `web/`:

```bash
cd web
npm install
npm start
```

Mở trình duyệt truy cập: **http://127.0.0.1:4200/**

## Tài khoản Demo (khi nạp bằng `--seed-demo`)

Tất cả tài khoản mẫu dùng chung mật khẩu mặc định: **`UniAssets@2026`**

| Vai trò | Email đăng nhập | Phạm vi phân quyền |
|---|---|---|
| Quản trị hệ thống | `admin.demo@uniassets.local` | Toàn trường (`All`) |
| Quản lý tài sản | `quanly.demo@uniassets.local` | Toàn trường (`All`) |
| Trưởng khoa | `truongkhoa.demo@uniassets.local` | Khoa CNTT & các bộ môn trực thuộc (`Subtree`) |
| Cán bộ bộ môn | `bomon.demo@uniassets.local` | Bộ môn Hệ thống thông tin (`Subtree`) |
| Nhân viên kiểm kê | `kiemke.demo@uniassets.local` | Khoa CNTT & các bộ môn trực thuộc (`Subtree`) |
| Kỹ thuật viên | `kythuat.demo@uniassets.local` | Các khoa chuyên môn & Phòng CNTT |
| Giảng viên | `giangvien.demo@uniassets.local` | Bộ môn Hệ thống thông tin (`Self`) |

## Tùy chọn bật Redis Cache

Ứng dụng mặc định tắt Redis ở môi trường phát triển (`Redis:Enabled = false`) để chạy ngay không cần cài thêm dịch vụ ngoài. Khi cần bật Redis cache cho truy vấn đọc/báo cáo, cấu hình biến môi trường hoặc `appsettings.Development.json`:

```json
{
  "Redis": {
    "Enabled": true,
    "Connection": "127.0.0.1:6379"
  }
}
```
