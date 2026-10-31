# UniAssets Angular

Frontend mới của UniAssets: Angular 22, Angular Material và JWT/OIDC Code + PKCE.

Hướng dẫn môi trường, tài khoản đầu tiên và kiểm thử: [docs/Phat_trien_dotnet.md](../docs/Phat_trien_dotnet.md).

Từ thư mục gốc dự án:

```powershell
. ./tools/use-dev-tools.ps1
npm.cmd --prefix web ci
npm.cmd --prefix web start
```

Mở đúng `http://127.0.0.1:4200`. API/OIDC chạy tại `http://127.0.0.1:5180`; không đổi hostname tùy ý vì OIDC kiểm tra redirect URI chính xác. Cấu hình công khai ở `public/config.json`, không đặt secret vào file này.

`npm run build` tạo production bundle; `npm test` chạy frontend unit tests. `npm run test:e2e` gọi fixture .NET để chạy browser smoke với API/DB thật; yêu cầu SQL Server test/local và Edge. Dừng ứng dụng đang dùng cổng 5180/4200 trước khi test E2E.

Đã có tổng quan, tài khoản/phạm vi, đơn vị/phòng, tài sản, hồ sơ công khai và tiếp nhận, bàn giao, sửa chữa, kiểm kê có minh chứng và báo cáo Excel.
