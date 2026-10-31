# Chuyển hồ sơ nguồn thành tài sản chờ đối soát

Thao tác được người dùng yêu cầu trên DB local: chuyển 4.402 dòng của TTN_PUBLIC_2025 vào Assets và bỏ đơn vị hồ sơ riêng. Toàn bộ dòng nguồn hiện ghi QuantityRaw=1. Không coi một tòa nhà là phòng vật lý hoặc tự sinh giao dịch sửa chữa, bàn giao, kiểm kê.

- Chạy migration `UnverifiedImportedAssets` trước. Trạng thái `unverified` hiển thị “Chưa đối soát”; chặn bàn giao và báo hỏng, chưa đưa vào snapshot kiểm kê. Người có quyền cập nhật tình trạng phải kiểm tra hồ sơ, nguyên giá và hiện trạng rồi đổi sang trạng thái phù hợp với lý do.
- Nguyên giá lưu 0 như giá trị chưa xác minh, giao diện tài sản hiển thị “Chưa đối soát”. Số tiền nguyên văn, giá trị còn lại, tên đầy đủ, URL, trang, mã băm và mọi cột nguồn vẫn giữ trong audit `import_source_unverified`. Báo cáo tổng giá trị chưa bao gồm nguyên giá của các hồ sơ này, không dùng tổng đó làm báo cáo kế toán hoàn chỉnh.
- Phân nhóm để test, không phải xác nhận đơn vị sở hữu thực tế: máy tính/PC/laptop → BM_HTTT; máy chiếu → BM_CNPM; mạng/switch/router/wifi/camera → BM_MMT; thiết bị khác → K_KYTHUAT; đất/nhà/công trình/phần mềm/xe → T_THIETBI. Không tự suy đoán phòng, ngày mua hoặc bảo hành.
- Mã `TS-` + (100000 + số thứ tự nguồn); giữ UUID nguồn làm UUID tài sản, tên hiển thị tối đa 200 ký tự. Tên nguyên bản không bị mất.
- Nguồn có lô, mã trùng, thiếu đơn vị đích, vượt độ dài lưu trữ hoặc đã có liên kết tiếp nhận sẽ dừng và rollback. Chạy lại sau hoàn thành nhận diện audit và không tạo trùng.

Trước khi thực hiện: dừng API/web, chạy `tools/backup-sqlserver.ps1 -VerifyRestore`, lưu bản xuất JSON nguồn trong `.local/backups`, áp dụng migration bằng `tools/manage-db.ps1 -Action migrate`. Sau đó chạy:

```powershell
sqlcmd -S '(localdb)\MSSQLLocalDB' -E -b -f 65001 -d UniAssets -i tools/sql/import-source-assets.sql
```

Đối chiếu sau chuyển: 4.402 tài sản mới, 4.402 audit nguồn tương ứng, không còn dòng PublishedAssets/Units mang mã TTN_PUBLIC_2025, tổng tài sản 4.468. Giữ 6 nguồn mô phỏng và các liên kết tiếp nhận của bộ dữ liệu trước; các dữ liệu nghiệp vụ đã có không bị xóa. Thông tin gốc Tây Nguyên vẫn là căn cứ xuất xứ trong ghi chú/audit và bản sao lưu, không đổi thành xuất xứ giả.

Kiểm thử `SourceConversionIsAtomicArchivesRawDataAndRequiresVerificationBeforeOperations` chạy trên DB riêng: rollback khi số lượng không hợp lệ, bảo toàn tên dài/raw, chặn sửa chữa/bàn giao/xóa khi chưa xác minh, cho phép bàn giao sau xác minh và không tạo trùng khi chạy lại.
