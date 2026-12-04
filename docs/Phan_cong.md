# Phân công và quy trình làm việc nhóm

Hướng dẫn từng bước (cài máy, PR, xử lý xung đột): [Huong_dan_thanh_vien.md](Huong_dan_thanh_vien.md).

Ba người, chia theo nghiệp vụ. Mỗi người làm trọn nhóm chức năng của mình (backend + giao diện + test), mở Pull Request (PR) để người khác xem trước khi gộp vào `main`.

## Phân công

| | Nhóm 1 — Tài sản | Nhóm 2 — Bàn giao & Sửa chữa | Nhóm 3 — Kiểm kê, Báo cáo, Quản trị |
|---|---|---|---|
| Người phụ trách | Nguyễn Long Vũ | Vũ Khánh Minh | Nguyễn Quốc Hiếu |
| Nhánh | `nhom1/...` | `nhom2/...` | `nhom3/...` |
| Chức năng | Tài sản, Tiếp nhận từ hồ sơ nguồn, Thanh lý | Bàn giao nhiều cấp, Sửa chữa, giao/nhận thiết bị sửa | Kiểm kê, Báo cáo/Excel, Thu chi, Đơn vị & phòng, Tài khoản & quyền |
| Backend (`src/UniAssets.Infrastructure/Operations/`) | `Assets.cs`, `PublishedAssets.cs`, `PublishedIntakes.cs`, `Disposals.cs` | `Transfers.cs`, `Repairs.cs`, `RepairHandover.cs` | `Inventories.cs`, `InventoryImageValidator.cs`, `Reports.cs`, `Cashflow.cs`, `Structure.cs`, `StructureDirectory.cs`, `CampusStructure.cs`, `../Authorization/UserAdministration.cs` |
| Controller (`src/UniAssets.Api/Controllers/`) | `Assets`, `Publications`, `Disposals` | `Transfers`, `Repairs` | `Inventories`, `Reports`, `Cashflow`, `Structure`, `Users` |
| Giao diện (`web/src/app/features/`) | `operations/assets.*`, `asset-intake.*`, `publication-intake.ts`, `disposals.*` | `operations/transfers.*`, `tickets.*`, `repair-asset-state.*`, `transfer-hierarchy.spec.ts` | `operations/inventories.*`, `reports.page.ts`, `cashflow*`, `structure*`, `room-contents.ts`, `users/` |
| Test (`tests/UniAssets.IntegrationTests/`, `web/tests/`) | `PublishedAssetTests`, `PublicationIntakeTests`, `LookupTests`; `intake-flow.cjs` | `RepairHandoverTests`, `TechnicianAssetStatusTests`, `OperationsSafetyTests`; `repair-document.cjs` | `CampusStructureTests`, `CashflowTests`, `InventoryImageValidationTests`, `UserAdministrationTests`; `cashflow-flow.cjs`, `structure-disposal-flow.cjs` |

### Vùng dùng chung — báo nhóm trước khi sửa

Sửa các file này ảnh hưởng cả ba nhóm. Nhắn nhóm trước, giữ PR nhỏ và gộp sớm:

- `src/UniAssets.Domain/` (entity), `src/UniAssets.Infrastructure/Persistence/` (DbContext, cấu hình bảng)
- `src/UniAssets.SqlServer.Migrations/` — **mỗi lúc chỉ một người thêm migration** (xem dưới)
- `src/UniAssets.Infrastructure/Operations/OperationModule.cs`, `OperationLocks.cs`, `CachedReads.cs`
- Xác thực/phân quyền: `src/UniAssets.Api/Auth/`, `AuthorizationController`, `AccountController`, `role-catalog.json`
- Giao diện chung: `web/src/app/shared/`, `core/`, `app.routes.ts`, `app.ts`, `styles.scss`
- `tools/`, `package.json`, `*.csproj`, `Directory.Build.props`

## Quy trình nhánh và PR

1. Cập nhật `main` trước khi bắt đầu việc mới:
   ```powershell
   git switch main
   git pull
   git switch -c nhom1/ten-viec-ngan
   ```
2. Commit nhỏ, tiêu đề tiếng Việt có dấu (xem `Repoagentai/01-luat-git-commit.md`).
3. Trước khi mở PR: `npm test` đạt (cần dừng `npm start`), tự đọc lại diff.
4. Đẩy nhánh và mở PR vào `main`:
   ```powershell
   git push -u origin nhom1/ten-viec-ngan
   ```
5. Ít nhất **một người nhóm khác** xem và duyệt PR. Không tự gộp PR của mình khi chưa ai duyệt.
6. Nhánh lâu ngày: `git pull --rebase origin main` thường xuyên để xung đột nhỏ.

### Migration (thay đổi bảng)

Hai người cùng thêm migration sẽ làm vênh model snapshot. Quy tắc:
- Nhắn nhóm "đang thêm migration" → `git pull` main mới nhất → tạo migration → mở PR ngay, gộp sớm.
- Nếu `main` đã có migration mới trong lúc bạn làm: xóa migration của mình, rebase, tạo lại.

## Cài đặt máy mới

Làm theo `README.md` (cần .NET 10, Node, PowerShell 7 bản MSI, SQL Server LocalDB). Lưu ý: PowerShell 7 cài từ Microsoft Store/MSIX không kết nối được LocalDB — dùng bản MSI.

### Dữ liệu

DB **không** nằm trong Git. Người giữ dữ liệu gửi file `.bak` qua Drive (không qua Git/chat công khai):

```powershell
pwsh ./tools/backup-sqlserver.ps1                       # máy có dữ liệu
pwsh ./tools/restore-sqlserver.ps1 -BackupFile <file.bak> # máy nhận
```

Mỗi người có DB riêng trên máy mình; dữ liệu nhập trên máy này không tự sang máy khác. Tài khoản demo (`.local/demo-accounts.json`) gửi riêng, không commit.

Không commit `.local/`, `.tools/`, `.env`, file `.bak`, mật khẩu, token.
