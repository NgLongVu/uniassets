using UniAssets.Application.Caching;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using UniAssets.Infrastructure.Persistence;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public abstract partial class OperationModule(UniAssetsDbContext context, IReadCache readCache)
{
    protected readonly UniAssetsDbContext db = context;
    protected readonly IReadCache cache = readCache;
    protected const string SearchCollation = "Latin1_General_100_BIN2";
    protected static PermissionScope Scope(CurrentAccess a, string p) => a.Permissions.SingleOrDefault(x => x.Permission == p) ?? new(p, false, []);
    protected static void Permit(CurrentAccess a, string p, string unit)
    {
        if (!Scope(a, p).Allows(unit))
            throw new BusinessError(403, "Bạn không có quyền thao tác trong đơn vị này.");
    }

    protected static void Global(CurrentAccess a, string p)
    {
        if (!Scope(a, p).AllUnits)
            throw new BusinessError(403, "Thay đổi cơ cấu cần quyền toàn trường.");
    }

    protected static void Version(VersionedEntity entity, Guid version)
    {
        if (version == Guid.Empty || entity.Version != version)
            throw new BusinessError(409, "Dữ liệu đã thay đổi. Hãy tải lại trước khi thao tác.");
    }

    protected static void Touch(VersionedEntity entity)
    {
        entity.Version = Guid.NewGuid();
        entity.UpdatedAt = DateTimeOffset.UtcNow;
    }

    protected static string Text(string? input, int min, int max, string label)
    {
        var value = input?.Trim() ?? "";
        if (value.Length < min || value.Length > max || value.Any(c => char.IsControl(c) && c is not ('\t' or '\n' or '\r')))
            throw new BusinessError(400, $"{label} phải có {min}–{max} ký tự hợp lệ.");
        return value;
    }

    protected static string Code(string? input)
    {
        var code = Text(input, 1, 80, "Mã").ToUpperInvariant();
        if (code.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('_' or '-' or '.')))
            throw new BusinessError(400, "Mã chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.");
        return code;
    }

    protected void Audit(CurrentAccess a, string type, object id, string action, object detail) => db.AuditEntries.Add(new() { ActorId = a.UserId, EntityType = type, EntityId = id.ToString()!, Action = action, Detail = JsonSerializer.Serialize(detail) });
    protected async Task<T> Finish<T>(IDbContextTransaction tx, T result, CancellationToken ct)
    {
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return result;
    }

    protected static async Task<PageResult<T>> Page<T>(IQueryable<T> query, int page, int size, CancellationToken ct)
    {
        page = Math.Clamp(page, 1, 100000);
        size = Math.Clamp(size, 1, 100);
        return new(await query.Skip((page - 1) * size).Take(size).ToArrayAsync(ct), await query.CountAsync(ct), page, size);
    }

    // Phân trang trên Id trước rồi mới tải dòng đầy đủ: sắp xếp dòng rộng ở trang sâu đòi memory grant lớn
    // và có thể chờ RESOURCE_SEMAPHORE tới timeout trên máy ít RAM (LocalDB/Express).
    protected static async Task<PageResult<TRow>> PageByIds<TEntity, TRow>(IQueryable<TEntity> filtered,
        Func<IQueryable<TEntity>, IOrderedQueryable<TEntity>> order, Func<IQueryable<TEntity>, IQueryable<TRow>> project,
        Func<TRow, Guid> rowId, int page, int size, CancellationToken ct) where TEntity : class
    {
        page = Math.Clamp(page, 1, 100000);
        size = Math.Clamp(size, 1, 100);
        var total = await filtered.CountAsync(ct);
        var ids = await order(filtered).ThenBy(x => EF.Property<Guid>(x, "Id")).Skip((page - 1) * size).Take(size)
            .Select(x => EF.Property<Guid>(x, "Id")).ToArrayAsync(ct);
        if (ids.Length == 0) return new([], total, page, size);
        var rows = await project(filtered.Where(x => ids.Contains(EF.Property<Guid>(x, "Id")))).ToArrayAsync(ct);
        var position = ids.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
        return new(rows.OrderBy(x => position[rowId(x)]).ToArray(), total, page, size);
    }

    protected async Task UnitExists(string id, CancellationToken ct)
    {
        if (!await db.Units.AnyAsync(x => x.Id == id, ct))
            throw new BusinessError(400, "Đơn vị không tồn tại.");
    }

    protected async Task<Room> RoomExists(Guid id, CancellationToken ct) => await db.Rooms.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy phòng.");
    protected async Task<Asset> AssetExists(Guid id, CancellationToken ct) => await db.Assets.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy tài sản.");
    protected IQueryable<Asset> AssetQuery(CurrentAccess a, string permission, ReportFilter filter)
    {
        var scope = Scope(a, permission);
        var query = db.Assets.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId));
        if (!string.IsNullOrEmpty(filter.UnitId))
            query = query.Where(x => x.UnitId == filter.UnitId);
        if (!string.IsNullOrEmpty(filter.Status))
            query = query.Where(x => x.Status == filter.Status);
        if (filter.RoomId is { } room)
            query = query.Where(x => x.RoomId == room);
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim().ToUpperInvariant();
            query = query.Where(x => x.Code.Contains(term) || EF.Functions.Collate(x.Name, SearchCollation).ToUpper().Contains(term));
        }

        return query;
    }

    protected static void ApplyAssetInput(Asset asset, AssetInput input)
    {
        if (input.Kind is not ("equipment" or "furniture" or "software" or "vehicle" or "building" or "land") ||
            asset.RoomId is not null && input.Kind is not ("equipment" or "furniture"))
            throw new BusinessError(400,"Loại tài sản hoặc vị trí không phù hợp.");
        asset.Kind=input.Kind;
        if (input.Price < 0 || input.Price > 9999999999999999.99m || decimal.Round(input.Price, 2) != input.Price || input.Bought is { } bought && input.Warranty < bought)
            throw new BusinessError(400, "Giá hoặc thời hạn bảo hành không hợp lệ.");
        asset.Code = Code(input.Code);
        asset.Name = Text(input.Name, 2, 200, "Tên tài sản");
        asset.Category = Text(input.Category, 1, 100, "Loại tài sản");
        asset.Price = input.Price;
        asset.Bought = input.Bought;
        asset.ReceivedOn = input.ReceivedOn ?? asset.ReceivedOn;
        if (input.SerialNumber is not null) asset.SerialNumber = Text(input.SerialNumber, 0, 150, "Số sê-ri");
        if (input.ReceiptReference is not null) asset.ReceiptReference = Text(input.ReceiptReference, 0, 200, "Chứng từ tiếp nhận");
        asset.Warranty = input.Warranty;
        asset.Note = Text(input.Note, 0, 2000, "Ghi chú");
        Touch(asset);
    }
}
