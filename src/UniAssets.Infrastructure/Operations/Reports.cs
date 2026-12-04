using UniAssets.Application.Caching;
using UniAssets.Infrastructure.Persistence;
using System.Data;
using System.Globalization;
using System.IO.Compression;
using System.Xml;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed class ReportOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IReportOperations
{
    private IQueryable<RepairTicket> ReportTickets(CurrentAccess a, string permission, ReportFilter filter, string[]? unitIds)
    {
        var scope = Scope(a, permission);
        var q = db.RepairTickets.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId));
        if (unitIds is not null)
            q = unitIds.Length == 1 ? q.Where(x => x.UnitId == unitIds[0]) : q.Where(x => unitIds.Contains(x.UnitId));
        else if (!string.IsNullOrEmpty(filter.UnitId))
            q = q.Where(x => x.UnitId == filter.UnitId);
        if (filter.RoomId is { } room)
            q = q.Where(x => x.RoomId == room);
        if (!string.IsNullOrEmpty(filter.Status))
            q = q.Where(x => db.Assets.Any(asset => asset.Id == x.AssetId && asset.Status == filter.Status));
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim().ToUpperInvariant();
            q = q.Where(x => x.Description.ToUpper().Contains(term) || db.Assets.Any(asset => asset.Id == x.AssetId && (asset.Code.Contains(term) || asset.Name.ToUpper().Contains(term))));
        }

        return q;
    }

    private async Task<ReportSummary> Calculate(CurrentAccess a, string permission, ReportFilter filter, string[]? unitIds, CancellationToken ct)
    {
        var q = AssetQuery(a, permission, filter, unitIds);
        var tickets = ReportTickets(a, permission, filter, unitIds);
        var scope = Scope(a, permission);
        var transfers = db.Transfers.AsNoTracking().Where(x => x.Status == "pending" && (scope.AllUnits || scope.UnitIds.Contains(x.FromUnitId) || scope.UnitIds.Contains(x.ToUnitId)));
        var inventories = db.Inventories.AsNoTracking().Where(x => x.Status == "open" && (scope.AllUnits || scope.UnitIds.Contains(x.UnitId)));
        if (unitIds is not null)
        {
            if (unitIds.Length == 1)
            {
                var single = unitIds[0];
                transfers = transfers.Where(x => x.FromUnitId == single || x.ToUnitId == single);
                inventories = inventories.Where(x => x.UnitId == single);
            }
            else
            {
                transfers = transfers.Where(x => unitIds.Contains(x.FromUnitId) || unitIds.Contains(x.ToUnitId));
                inventories = inventories.Where(x => unitIds.Contains(x.UnitId));
            }
        }
        else if (!string.IsNullOrEmpty(filter.UnitId))
        {
            transfers = transfers.Where(x => x.FromUnitId == filter.UnitId || x.ToUnitId == filter.UnitId);
            inventories = inventories.Where(x => x.UnitId == filter.UnitId);
        }

        if (filter.RoomId is { } roomId)
        {
            transfers = transfers.Where(x => x.FromRoomId == roomId || x.ToRoomId == roomId);
            inventories = inventories.Where(x => x.RoomId == roomId);
        }

        if (!string.IsNullOrEmpty(filter.Status))
        {
            transfers = transfers.Where(x => db.Assets.Any(asset => asset.Id == x.AssetId && asset.Status == filter.Status));
            inventories = inventories.Where(x => db.InventoryItems.Any(item => item.InventoryId == x.Id && item.IsActive && db.Assets.Any(asset => asset.Id == item.AssetId && asset.Status == filter.Status)));
        }

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim().ToUpperInvariant();
            transfers = transfers.Where(x => db.Assets.Any(asset => asset.Id == x.AssetId && (asset.Code.Contains(term) || asset.Name.ToUpper().Contains(term))));
            inventories = inventories.Where(x => x.Name.ToUpper().Contains(term));
        }

        return new(await q.CountAsync(ct), await q.SumAsync(x => x.Price, ct), await q.CountAsync(x => x.Status == "broken", ct), await q.CountAsync(x => x.Status == "repair", ct), await q.CountAsync(x => x.Status == "retired", ct), await tickets.CountAsync(x => x.Status != "done" && x.Status != "rejected", ct), await tickets.Where(x => x.Status != "done" && x.Status != "rejected").SumAsync(x => x.Cost, ct), await tickets.Where(x => x.Status == "done").SumAsync(x => x.Cost, ct), await transfers.CountAsync(ct), await inventories.CountAsync(ct), await q.CountAsync(x => x.Status == "liquidated", ct), await q.CountAsync(x => x.Status == "good", ct), await q.CountAsync(x => x.Status == "unverified", ct));
    }

    public async Task<ReportSummary> Summary(CurrentAccess a, ReportFilter filter, CancellationToken ct)
    {
        if (!a.HasPermission("reports.read"))
            throw new BusinessError(403, "Chưa có quyền xem báo cáo.");
        var keyFilter = new
        {
            UnitId = filter.UnitId ?? "",
            Search = filter.Search?.Trim().ToUpperInvariant() ?? "",
            Status = filter.Status ?? "",
            filter.RoomId,
            filter.IncludeDescendants
        };
        return await CachedRead(a, "reports.read", "summary", keyFilter, TimeSpan.FromSeconds(30), async () =>
        {
            var unitIds = await UnitFilterIds(filter, ct);
            return await Calculate(a, "reports.read", filter, unitIds, ct);
        }, ct);
    }

    private static string AssetStatusLabel(string status) => status switch
    {
        "good" => "Hoạt động tốt",
        "broken" => "Hỏng",
        "repair" => "Đang sửa",
        "retired" => "Ngừng sử dụng",
        "liquidated" => "Đã thanh lý",
        "unverified" => "Chưa đối soát",
        _ => status
    };

    private static string TicketStatusLabel(string status) => status switch
    {
        "new" => "Mới tiếp nhận",
        "received" => "Đã phân công",
        "progress" => "Đang sửa chữa",
        "waiting" => "Chờ xác nhận",
        "done" => "Hoàn tất",
        "rejected" => "Từ chối",
        _ => status
    };

    public async Task<byte[]> Export(CurrentAccess a, ReportFilter filter, CancellationToken ct)
    {
        if (!a.HasPermission("reports.export"))
            throw new BusinessError(403, "Chưa có quyền xuất báo cáo.");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Snapshot, ct);
        var unitIds = await UnitFilterIds(filter, ct);
        var query = AssetQuery(a, "reports.export", filter, unitIds);
        var tq = ReportTickets(a, "reports.export", filter, unitIds);
        if (await query.CountAsync(ct) > 20000 || await tq.CountAsync(ct) > 20000)
            throw new BusinessError(400, "Báo cáo quá 20.000 dòng. Hãy thu hẹp bộ lọc.");
        var assets = await query.OrderBy(x => x.Code).ToArrayAsync(ct);
        var tickets = await tq.OrderBy(x => x.CreatedAt).ToArrayAsync(ct);
        var sum = await Calculate(a, "reports.export", filter, unitIds, ct);
        var unitNames = await db.Units.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, StringComparer.Ordinal, ct);
        var roomIds = assets.Where(x => x.RoomId is not null).Select(x => x.RoomId!.Value)
            .Concat(tickets.Where(x => x.RoomId is not null).Select(x => x.RoomId!.Value))
            .Distinct()
            .ToArray();
        var roomNames = roomIds.Length == 0
            ? new Dictionary<Guid, string>()
            : await db.Rooms.AsNoTracking().Where(x => roomIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Code + " · " + x.Name, ct);
        var ticketAssetIds = tickets.Where(x => x.AssetId is not null).Select(x => x.AssetId!.Value).Distinct().ToArray();
        var ticketAssets = ticketAssetIds.Length == 0
            ? new Dictionary<Guid, string>()
            : await db.Assets.AsNoTracking().Where(x => ticketAssetIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Code + " · " + x.Name, ct);
        await tx.CommitAsync(ct);
        var sheets = new (string Name, object? [][] Rows)[]
        {
            ("Tổng hợp", [["Chỉ số", "Giá trị"], ["Tài sản", sum.Assets], ["Nguyên giá", sum.AssetValue], ["Hoạt động tốt", sum.Good], ["Hỏng", sum.Broken], ["Đang sửa", sum.Repair], ["Ngừng sử dụng", sum.Retired], ["Đã thanh lý", sum.Liquidated], ["Chưa đối soát", sum.Unverified], ["Sự cố đang mở", sum.OpenTickets], ["Chi phí dự kiến", sum.EstimatedRepairCost], ["Chi phí đã xác nhận", sum.ConfirmedRepairCost], ["Bàn giao chờ nhận", sum.PendingTransfers], ["Kiểm kê đang mở", sum.OpenInventories]]),
            ("Tài sản", new object? [][] { ["Mã", "Tên", "Loại", "Mã đơn vị", "Đơn vị", "Phòng", "Tình trạng", "Nguyên giá", "Ngày mua", "Bảo hành", "Ghi chú"] }.Concat(assets.Select(x => new object? [] { x.Code, x.Name, x.Category, x.UnitId, unitNames.GetValueOrDefault(x.UnitId, x.UnitId), x.RoomId is { } r ? roomNames.GetValueOrDefault(r, r.ToString()) : "", AssetStatusLabel(x.Status), x.Price, x.Bought?.ToString("yyyy-MM-dd"), x.Warranty?.ToString("yyyy-MM-dd"), x.Note })).ToArray()),
            ("Sửa chữa", new object? [][] { ["Mã phiếu", "Mã đơn vị", "Đơn vị", "Tài sản", "Phòng", "Mô tả", "Trạng thái", "Chi phí", "Kết quả"] }.Concat(tickets.Select(x => new object? [] { x.Id.ToString(), x.UnitId, unitNames.GetValueOrDefault(x.UnitId, x.UnitId), x.AssetId is { } aid ? ticketAssets.GetValueOrDefault(aid, aid.ToString()) : "", x.RoomId is { } rid ? roomNames.GetValueOrDefault(rid, rid.ToString()) : "", x.Description, TicketStatusLabel(x.Status), x.Cost, x.Result })).ToArray())
        };
        return Workbook(sheets);
    }

    // Minimal SpreadsheetML package, using inline strings so user input cannot become Excel formulas.
    internal static byte[] Workbook((string Name, object? [][] Rows)[] sheets)
    {
        const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        using var output = new MemoryStream();
        using (var zip = new ZipArchive(output, ZipArchiveMode.Create, true))
        {
            void Xml(string path, Action<XmlWriter> write)
            {
                using var stream = zip.CreateEntry(path).Open();
                using var xml = XmlWriter.Create(stream, new XmlWriterSettings { Encoding = new System.Text.UTF8Encoding(false) });
                write(xml);
            }

            Xml("[Content_Types].xml", x =>
            {
                x.WriteStartElement("Types", "http://schemas.openxmlformats.org/package/2006/content-types");
                void Type(string element, string key, string value, string content)
                {
                    x.WriteStartElement(element);
                    x.WriteAttributeString(key, value);
                    x.WriteAttributeString("ContentType", content);
                    x.WriteEndElement();
                }

                Type("Default", "Extension", "rels", "application/vnd.openxmlformats-package.relationships+xml");
                Type("Default", "Extension", "xml", "application/xml");
                Type("Override", "PartName", "/xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml");
                for (var i = 0; i < sheets.Length; i++)
                    Type("Override", "PartName", $"/xl/worksheets/sheet{i + 1}.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml");
                x.WriteEndElement();
            });
            void Relationships(string path, (string Id, string Type, string Target)[] entries) => Xml(path, x =>
            {
                x.WriteStartElement("Relationships", "http://schemas.openxmlformats.org/package/2006/relationships");
                foreach (var r in entries)
                {
                    x.WriteStartElement("Relationship");
                    x.WriteAttributeString("Id", r.Id);
                    x.WriteAttributeString("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/" + r.Type);
                    x.WriteAttributeString("Target", r.Target);
                    x.WriteEndElement();
                }

                x.WriteEndElement();
            });
            Relationships("_rels/.rels", [("rId1", "officeDocument", "xl/workbook.xml")]);
            Relationships("xl/_rels/workbook.xml.rels", sheets.Select((_, i) => ($"rId{i + 1}", "worksheet", $"worksheets/sheet{i + 1}.xml")).ToArray());
            Xml("xl/workbook.xml", x =>
            {
                x.WriteStartElement("workbook", ns);
                x.WriteStartElement("sheets", ns);
                for (var i = 0; i < sheets.Length; i++)
                {
                    x.WriteStartElement("sheet", ns);
                    x.WriteAttributeString("name", sheets[i].Name);
                    x.WriteAttributeString("sheetId", (i + 1).ToString(CultureInfo.InvariantCulture));
                    x.WriteAttributeString("r", "id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships", $"rId{i + 1}");
                    x.WriteEndElement();
                }

                x.WriteEndElement();
                x.WriteEndElement();
            });
            for (var i = 0; i < sheets.Length; i++)
            {
                var rows = sheets[i].Rows;
                Xml($"xl/worksheets/sheet{i + 1}.xml", x =>
                {
                    x.WriteStartElement("worksheet", ns);
                    x.WriteStartElement("sheetData", ns);
                    for (var rowIndex = 0; rowIndex < rows.Length; rowIndex++)
                    {
                        var row = rows[rowIndex];
                        var number = (rowIndex + 1).ToString(CultureInfo.InvariantCulture);
                        x.WriteStartElement("row", ns);
                        x.WriteAttributeString("r", number);
                        for (var col = 0; col < row.Length; col++)
                        {
                            var cell = row[col];
                            x.WriteStartElement("c", ns);
                            x.WriteAttributeString("r", Column(col + 1) + number);
                            if (cell is decimal or int)
                                x.WriteElementString("v", ns, Convert.ToString(cell, CultureInfo.InvariantCulture));
                            else
                            {
                                x.WriteAttributeString("t", "inlineStr");
                                x.WriteStartElement("is", ns);
                                x.WriteElementString("t", ns, cell?.ToString() ?? "");
                                x.WriteEndElement();
                            }

                            x.WriteEndElement();
                        }

                        x.WriteEndElement();
                    }

                    x.WriteEndElement();
                    x.WriteEndElement();
                });
            }
        }

        return output.ToArray();
    }

    private static string Column(int number)
    {
        var value = "";
        while (number > 0)
        {
            number--;
            value = (char)('A' + number % 26) + value;
            number /= 26;
        }

        return value;
    }
}
