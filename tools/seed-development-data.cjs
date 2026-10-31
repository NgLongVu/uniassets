"use strict";
// Retired: this script used a local file to guess the database behind a live API.
// Seeding operational data through that API is no longer supported.
console.error("Đã ngừng seed vào API đang chạy. Dùng tools/test-dotnet.ps1: fixture tự tạo database SQL Server test riêng và tự dọn; không ghi dữ liệu giả vào UniAssets.");
process.exitCode = 1;
