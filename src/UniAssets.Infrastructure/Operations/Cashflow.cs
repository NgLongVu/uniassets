using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Infrastructure.Operations;

public sealed class CashflowOperations(UniAssetsDbContext db, IReadCache cache, TimeProvider clock) : OperationModule(db, cache), ICashflowOperations
{
    private DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().ToOffset(TimeSpan.FromHours(7)).DateTime);
    private static readonly DateOnly Earliest = new(1900, 1, 1);
    private static readonly DateOnly Latest = new(2200, 12, 31);
    private static string Hash(object value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(value))));

    private (DateOnly From, DateOnly To) Bounds(CashflowFilter filter)
    {
        var year = filter.Year ?? Today.Year;
        if (year is < 1900 or > 2200) throw new BusinessError(400, "Năm phải từ 1900 đến 2200.");
        if (filter.Period == "month")
        {
            var month = filter.Month ?? Today.Month;
            if (month is < 1 or > 12) throw new BusinessError(400, "Tháng phải từ 1 đến 12.");
            return (new(year, month, 1), new(year, month, DateTime.DaysInMonth(year, month)));
        }
        if (filter.Period == "year") return (new(year, 1, 1), new(year, 12, 31));
        if (filter.Period != "range" || filter.From is not { } from || filter.To is not { } to || from > to || from < Earliest || to > Latest)
            throw new BusinessError(400, "Chọn tháng, năm hoặc khoảng ngày hợp lệ (từ ngày không sau đến ngày).");
        return (from, to);
    }

    private async Task<IQueryable<CashflowEntry>> Query(CurrentAccess actor, string permission, CashflowFilter filter, CancellationToken ct)
    {
        if (!actor.HasPermission(permission)) throw new BusinessError(403, "Bạn chưa có quyền xem báo cáo thu chi.");
        var (from, to) = Bounds(filter);
        if (!string.IsNullOrEmpty(filter.Direction) && filter.Direction is not ("income" or "expense"))
            throw new BusinessError(400, "Loại thu chi không hợp lệ.");
        var scope = Scope(actor, permission);
        var query = db.CashflowEntries.AsNoTracking().Where(x => !x.Cancelled && x.OccurredOn >= from && x.OccurredOn <= to && (scope.AllUnits || scope.UnitIds.Contains(x.UnitId)));
        if (!string.IsNullOrEmpty(filter.UnitId))
        {
            var ids = new HashSet<string>(StringComparer.Ordinal) { filter.UnitId };
            if (filter.IncludeDescendants)
            {
                var units = await db.Units.AsNoTracking().Select(x => new { x.Id, x.ParentId }).ToArrayAsync(ct);
                var queue = new Queue<string>(); queue.Enqueue(filter.UnitId);
                while (queue.TryDequeue(out var parent))
                    foreach (var child in units.Where(x => x.ParentId == parent)) if (ids.Add(child.Id)) queue.Enqueue(child.Id);
            }
            query = query.Where(x => ids.Contains(x.UnitId));
        }
        if (filter.RoomId is { } room) query = query.Where(x => x.RoomId == room);
        if (!string.IsNullOrEmpty(filter.Direction)) query = query.Where(x => x.Direction == filter.Direction);
        return query;
    }

    private IQueryable<CashflowRow> Rows(IQueryable<CashflowEntry> query) => query.OrderByDescending(x => x.OccurredOn).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
        .Select(x => new CashflowRow(x.Id, x.Version, x.OccurredOn, x.Direction, x.Category, x.Amount, x.DocumentNumber, x.Description, x.Counterparty, x.Reference, x.UnitId,
            db.Units.Where(u => u.Id == x.UnitId).Select(u => u.Name).First(), x.RoomId,
            db.Rooms.Where(r => r.Id == x.RoomId).Select(r => r.Code + " · " + r.Name).FirstOrDefault()));

    private static async Task<CashflowCategoryTotal[]> Totals(IQueryable<CashflowEntry> query, CancellationToken ct) =>
        await query.GroupBy(x => new { x.Direction, x.Category }).OrderBy(g => g.Key.Direction).ThenBy(g => g.Key.Category).Select(g => new CashflowCategoryTotal(g.Key.Direction, g.Key.Category, g.Sum(x => x.Amount), g.Count())).ToArrayAsync(ct);

    public async Task<CashflowReport> Report(CurrentAccess actor, CashflowFilter filter, int page, int size, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Snapshot, ct);
        var query = await Query(actor, "reports.read", filter, ct);
        var totals = await Totals(query, ct);
        var income = totals.Where(x => x.Direction == "income").Sum(x => x.Amount);
        var expense = totals.Where(x => x.Direction == "expense").Sum(x => x.Amount);
        var rows = await Page(Rows(query), page, size, ct);
        var (from, to) = Bounds(filter);
        await tx.CommitAsync(ct);
        return new(from, to, income, expense, income - expense, totals, rows);
    }

    public async Task<byte[]> Export(CurrentAccess actor, CashflowFilter filter, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Snapshot, ct);
        if (!actor.HasPermission("reports.export")) throw new BusinessError(403, "Bạn chưa có quyền xuất thu chi.");
        var query = await Query(actor, "reports.read", filter, ct);
        var exportScope = Scope(actor, "reports.export");
        if (await query.AnyAsync(x => !exportScope.AllUnits && !exportScope.UnitIds.Contains(x.UnitId), ct))
            throw new BusinessError(403, "Phạm vi được xuất hẹp hơn báo cáo đang xem. Hãy lọc đơn vị được cấp quyền xuất để số tổng và chi tiết khớp nhau.");
        if (await query.CountAsync(ct) > 20000) throw new BusinessError(400, "Báo cáo quá 20.000 khoản. Hãy thu hẹp thời gian hoặc đơn vị.");
        var totals = await Totals(query, ct);
        var rows = await Rows(query).ToArrayAsync(ct);
        var (from, to) = Bounds(filter);
        await tx.CommitAsync(ct);
        var income = totals.Where(x => x.Direction == "income").Sum(x => x.Amount);
        var expense = totals.Where(x => x.Direction == "expense").Sum(x => x.Amount);
        return ReportOperations.Workbook([
            ("Tổng hợp thu chi", new object?[][] { ["Từ ngày", from.ToString("yyyy-MM-dd")], ["Đến ngày", to.ToString("yyyy-MM-dd")], ["Đơn vị lọc", filter.UnitId ?? "Tất cả trong phạm vi"], ["Phòng lọc", filter.RoomId?.ToString() ?? "Tất cả"], ["Loại lọc", filter.Direction ?? "Thu và chi"], ["Tổng thu", income], ["Tổng chi", expense], ["Thu trừ chi", income - expense] }),
            ("Chi tiết thu chi", new object?[][] { ["Ngày thu chi", "Loại", "Nhóm", "Số phiếu", "Nội dung", "Đơn vị", "Phòng", "Đối tác", "Tham chiếu", "Số tiền (VND)"] }.Concat(rows.Select(x => new object?[] { x.OccurredOn.ToString("yyyy-MM-dd"), x.Direction == "income" ? "Thu" : "Chi", CategoryName(x.Category), x.DocumentNumber, x.Description, x.UnitName, x.RoomName, x.Counterparty, x.Reference, x.Amount })).ToArray())
        ]);
    }

    internal static string CategoryName(string category) => category switch { "purchase" => "Mua sắm", "repair" => "Sửa chữa", "maintenance" => "Bảo trì", "disposal" => "Thu thanh lý", "funding" => "Kinh phí tiếp nhận", _ => "Khác" };

    public async Task<CashflowEntry> Record(CurrentAccess actor, CashflowInput input, CancellationToken ct)
    {
        Permit(actor, "finance.record", input.UnitId);
        if (input.RequestId == Guid.Empty || input.OccurredOn < Earliest || input.OccurredOn > Today || input.Amount <= 0 || input.Amount > 9999999999999999.99m || decimal.Round(input.Amount, 2) != input.Amount)
            throw new BusinessError(400, "Ngày thu chi không được trong tương lai; số tiền phải lớn hơn 0, tối đa 2 chữ số thập phân và có mã yêu cầu hợp lệ.");
        if (input.Direction is not ("income" or "expense") || input.Category != "other" && !(input.Direction == "income" ? input.Category is "disposal" or "funding" : input.Category is "purchase" or "repair" or "maintenance"))
            throw new BusinessError(400, "Nhóm khoản thu hoặc chi không hợp lệ.");
        var document = Text(input.DocumentNumber, 1, 80, "Số phiếu").ToUpperInvariant();
        var description = Text(input.Description, 3, 2000, "Nội dung");
        var counterparty = Text(input.Counterparty, 0, 150, "Đối tác");
        var reference = Text(input.Reference, 0, 200, "Tham chiếu");
        var hash = Hash(new { input.OccurredOn, input.Direction, input.Category, input.UnitId, input.RoomId, input.Amount, document, description, counterparty, reference });
        var keys = new List<string> { "cashflow:" + input.RequestId.ToString("N"), "cashflow-document:" + Hash(new { input.UnitId, input.Direction, document }) };
        AddRoom(keys, input.RoomId);
        await using var tx = await Begin(ct, () => Task.FromResult(keys.ToArray()));
        var previous = await db.CashflowEntries.SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
        if (previous is not null)
        {
            Permit(actor, "finance.record", previous.UnitId);
            if (previous.CreatorId != actor.UserId || previous.RequestHash != hash || previous.Cancelled) throw new BusinessError(409, "Mã yêu cầu đã dùng cho khoản khác hoặc khoản đã hủy.");
            await tx.CommitAsync(ct);
            return previous;
        }
        await UnitExists(input.UnitId, ct);
        if (input.RoomId is { } roomId && (await RoomExists(roomId, ct)).UnitId != input.UnitId)
            throw new BusinessError(400, "Phòng phải thuộc đúng đơn vị ghi nhận thu chi.");
        if (await db.CashflowEntries.AnyAsync(x => !x.Cancelled && x.UnitId == input.UnitId && x.Direction == input.Direction && x.DocumentNumber == document, ct))
            throw new BusinessError(409, "Số phiếu thu/chi đã tồn tại trong đơn vị. Kiểm tra để tránh ghi nhận trùng.");
        var entry = new CashflowEntry { Id = input.RequestId, OccurredOn = input.OccurredOn, Direction = input.Direction, Category = input.Category, UnitId = input.UnitId, RoomId = input.RoomId, Amount = input.Amount, DocumentNumber = document, Description = description, Counterparty = counterparty, Reference = reference, CreatorId = actor.UserId, RequestHash = hash };
        db.CashflowEntries.Add(entry);
        Audit(actor, "CashflowEntry", entry.Id, "record", new { entry.Direction, entry.Category, entry.Amount, entry.OccurredOn, entry.DocumentNumber, entry.UnitId });
        return await Finish(tx, entry, ct);
    }

    public async Task<CashflowEntry> Cancel(CurrentAccess actor, Guid id, CashflowCancellation input, CancellationToken ct)
    {
        // A separate permission and version check protect correction of recorded money.
        await using var tx = await Begin(ct, () => Task.FromResult(new[] { "cashflow:" + id.ToString("N") }));
        var entry = await db.CashflowEntries.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy khoản thu chi.");
        Permit(actor, "finance.cancel", entry.UnitId);
        Version(entry, input.Version);
        if (entry.Cancelled) throw new BusinessError(409, "Khoản này đã được hủy.");
        entry.CancellationReason = Text(input.Reason, 5, 2000, "Lý do hủy");
        entry.Cancelled = true; entry.CancelledAt = clock.GetUtcNow(); entry.CancelledBy = actor.UserId;
        Touch(entry);
        Audit(actor, "CashflowEntry", entry.Id, "cancel", new { entry.CancellationReason, entry.Amount, entry.DocumentNumber });
        return await Finish(tx, entry, ct);
    }
}
