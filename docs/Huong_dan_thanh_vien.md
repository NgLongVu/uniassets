# Hướng dẫn chi tiết cho thành viên nhóm

Làm lần lượt từ trên xuống. Phần A–D làm **một lần** khi mới vào dự án; phần E–G dùng **hằng ngày**. Phân công xem [Phan_cong.md](Phan_cong.md).

| Người | Nhóm | Nhánh của mình |
|---|---|---|
| Nguyễn Long Vũ | 1 — Tài sản, Tiếp nhận, Thanh lý | `nhom1/tai-san` |
| Vũ Khánh Minh | 2 — Bàn giao, Sửa chữa | `nhom2/ban-giao-sua-chua` |
| Nguyễn Quốc Hiếu | 3 — Kiểm kê, Báo cáo, Thu chi, Đơn vị & phòng, Tài khoản | `nhom3/kiem-ke-bao-cao` |

Mọi lệnh dưới đây gõ trong **PowerShell 7** (mở Start → gõ `pwsh`), trừ khi ghi khác.

---

## A. Cài công cụ (một lần)

| Công cụ | Phiên bản | Cách cài |
|---|---|---|
| Git | mới nhất | `winget install --id Git.Git` |
| PowerShell 7 | 7.x, **bản MSI** | `winget install --id Microsoft.PowerShell --installer-type wix` |
| .NET SDK | 10.0.403 trở lên (10.0.x) | `winget install --id Microsoft.DotNet.SDK.10` |
| Node.js | **24.x** (không dùng 25/26) | Tải bản v24 ở https://nodejs.org/en/download |
| SQL Server LocalDB | 2022 | Tải SQL Server Express tại https://www.microsoft.com/sql-server/sql-server-downloads → chạy bộ cài → **Download Media** → chọn **LocalDB** → cài file `SqlLocalDB.msi` |
| SSMS (tùy chọn) | mới nhất | Xem dữ liệu bằng giao diện: https://aka.ms/ssmsfullsetup |

> ⚠️ **PowerShell 7 bản Microsoft Store (MSIX) không kết nối được LocalDB.** Nếu `Get-Command pwsh` trả về đường dẫn có `WindowsApps`, gỡ đi (`winget uninstall Microsoft.PowerShell`) rồi cài lại bằng lệnh trên có `--installer-type wix`.

Kiểm tra (đóng và mở lại PowerShell sau khi cài):

```powershell
git --version
dotnet --version        # 10.0.x
node --version          # v24.x
npm --version           # 11.x
SqlLocalDB.exe info     # thấy MSSQLLocalDB
(Get-Command pwsh).Source   # C:\Program Files\PowerShell\7\pwsh.exe
```

Khai báo tên cho Git (dùng đúng email tài khoản GitHub):

```powershell
git config --global user.name "Họ Tên"
git config --global user.email "email-github@example.com"
```

## B. Lấy code (một lần)

1. Chấp nhận lời mời vào repo trong email GitHub (chủ repo gửi qua *Settings → Collaborators*).
2. Clone vào thư mục **đường dẫn ngắn, không dấu** (tránh lỗi đường dẫn dài), ví dụ `C:\src`:

```powershell
mkdir C:\src; cd C:\src
git clone https://github.com/NgLongVu/uniassets.git
cd uniassets
git switch nhom2/ban-giao-sua-chua      # đổi theo nhánh của bạn
```

Lần đầu Git hỏi đăng nhập GitHub → chọn **Sign in with your browser**.

3. Cài thư viện:

```powershell
dotnet restore UniAssets.sln --locked-mode
npm --prefix web ci
```

## C. Dữ liệu (một lần)

DB **không có trong Git**. Nhận từ Long Vũ qua Drive:
- file `uniassets_sqlserver_....bak` (bản sao DB)
- file `demo-accounts.json` (tài khoản demo — **không** gửi lên Git/nhóm chat công khai)

```powershell
mkdir .local\backups -Force
# Chép file .bak vào .local\backups và demo-accounts.json vào .local\
pwsh ./tools/restore-sqlserver.ps1 -BackupFile .local\backups\<tên-file>.bak
```

Script dùng LocalDB mặc định và tạo DB `UniAssets`. Nếu báo DB đã có, thêm `-Replace` (dữ liệu cũ trên máy bạn sẽ bị ghi đè).

## D. Chạy thử (một lần, sau đó hằng ngày)

```powershell
npm start
```

- Lần đầu mất vài phút (build API + Angular). Trình duyệt tự mở http://127.0.0.1:4200.
- Bấm **Đăng nhập hệ thống** → dùng tài khoản trong `demo-accounts.json` (ví dụ `admin.demo@uniassets.local`).
- Dừng: bấm `Ctrl+C` trong cửa sổ đang chạy.
- Thông báo "Redis chưa khởi động được" là bình thường trên máy mới — app vẫn chạy, chỉ tắt cache.

---

## E. Làm việc hằng ngày

### 1. Bắt đầu một việc mới

```powershell
git switch main
git pull                                   # lấy code mới nhất của cả nhóm
git switch -c nhom2/sua-loi-xac-nhan-ban-giao   # nhánh con cho việc này
```

Tên nhánh: `nhomX/` + mô tả ngắn, không dấu, nối bằng `-`. Mỗi việc (một chức năng / một lỗi) một nhánh.

### 2. Sửa code, chạy thử

- Chỉ sửa file thuộc nhóm mình (bảng trong [Phan_cong.md](Phan_cong.md)). Cần sửa **vùng dùng chung** → nhắn nhóm trước.
- `npm start` để xem trên giao diện; sửa Angular thì trang tự tải lại; sửa C# thì `Ctrl+C` rồi `npm start` lại.

### 3. Commit

```powershell
git status                     # xem file đã đổi
git diff                       # đọc lại thay đổi
git add <file1> <file2>        # chỉ thêm file của việc này, KHÔNG dùng "git add ." mù
git commit -m "Sửa lỗi xác nhận bàn giao khi phòng đã đầy"
```

Tiêu đề tiếng Việt có dấu, nói rõ thay đổi gì. Commit nhỏ, nhiều lần cũng được.

### 4. Chạy test trước khi gửi

```powershell
# dừng npm start trước (test dùng cổng 4200/5180)
npm test
```

Phải đạt hết. Nếu vài test integration lỗi "transport-level error" (LocalDB ngắt kết nối khi chạy nặng), chạy lại riêng test đó:

```powershell
dotnet test tests/UniAssets.IntegrationTests --filter "FullyQualifiedName~TenTest"
```

### 5. Đẩy nhánh lên GitHub

```powershell
git push -u origin nhom2/sua-loi-xac-nhan-ban-giao
```

## F. Mở Pull Request (PR)

1. Vào https://github.com/NgLongVu/uniassets → hiện thanh vàng **Compare & pull request** → bấm. (Hoặc tab **Pull requests → New pull request**, chọn `base: main` ← `compare: nhánh của bạn`.)
2. Tiêu đề: giống tiêu đề commit chính.
3. Nội dung: mẫu có sẵn — điền "Thay đổi gì", tick nhóm và các mục đã kiểm tra.
4. Bên phải, **Reviewers** → chọn một người nhóm khác.
5. Bấm **Create pull request**.

### Khi được nhờ review PR của người khác

1. Mở PR → tab **Files changed** → đọc từng file.
2. Thấy vấn đề: bấm dấu **+** ở dòng đó để ghi nhận xét.
3. Muốn chạy thử trên máy mình:
   ```powershell
   git fetch
   git switch nhom1/ten-nhanh-cua-ho
   npm start
   ```
4. Xong: **Review changes** → *Approve* (đồng ý) hoặc *Request changes* (cần sửa).

### Gộp PR

Chỉ gộp khi đã có người **Approve**: bấm **Squash and merge** (hoặc *Merge pull request*) → **Delete branch**. Sau đó mọi người `git switch main; git pull`.

## G. Xử lý xung đột (conflict)

Khi GitHub báo PR "has conflicts", hoặc định kỳ để nhánh không bị cũ:

```powershell
git switch nhom2/ten-nhanh
git fetch origin
git rebase origin/main
```

Nếu báo `CONFLICT` ở file nào:
1. Mở file đó, tìm đoạn `<<<<<<<` … `=======` … `>>>>>>>`; giữ phần đúng, xóa các dấu.
2. `git add <file>` rồi `git rebase --continue`. Lặp đến khi xong.
3. Rối quá: `git rebase --abort` để quay lại như trước, rồi nhắn nhóm.
4. Đẩy lại (bắt buộc sau rebase): `git push --force-with-lease`

> Chỉ `--force-with-lease` trên **nhánh của mình**. Không bao giờ force push `main`.

### Migration (đổi cấu trúc bảng)

1. Nhắn nhóm: "Mình đang thêm migration".
2. `git switch main; git pull` → tạo nhánh → thêm migration → mở PR và gộp **sớm**.
3. Nếu trong lúc đó `main` có migration mới: xóa migration của mình, `git rebase origin/main`, tạo lại migration.

---

## Lỗi hay gặp

| Lỗi | Cách xử lý |
|---|---|
| `NETSDK1064: Package ... was not found` | Chạy `. ./tools/use-dev-tools.ps1; dotnet restore UniAssets.sln --locked-mode` rồi `npm start` lại |
| `Không kết nối được SQL Server` / `Login timeout` khi dùng pwsh | PowerShell bản Store — cài lại bản MSI (phần A) |
| Cổng 4200 hoặc 5180 đang bận | Một phiên `npm start` khác đang chạy — đóng nó, hoặc khởi động lại máy |
| Trang tài sản báo "Không thể kết nối cơ sở dữ liệu" sau 30 giây | Thường do LocalDB vừa khởi động; bấm **Thử tải lại** |
| Tải lại trang (F5) bị đăng xuất | Bình thường — token chỉ giữ trong bộ nhớ; bấm **Đăng nhập hệ thống** để vào lại |
| `git push` bị từ chối (`rejected`) | Có người đẩy trước: `git pull --rebase` rồi push lại |
| Lỡ commit file `.local`, `.bak`, mật khẩu | **Đừng push.** Nhắn nhóm ngay; chưa push thì `git reset --soft HEAD~1` để gỡ commit cuối |

## Quy tắc chung

- Không đẩy thẳng vào `main`; mọi thay đổi qua PR có người duyệt.
- Không commit `.local/`, `.tools/`, `.env`, file `.bak`, mật khẩu, token.
- Mỗi người có DB riêng trên máy mình; dữ liệu nhập trên máy bạn **không** tự sang máy người khác.
- Đọc `Repoagentai/01-luat-git-commit.md` và `02-luat-kiem-tra-logic.md` trước khi bắt đầu.
