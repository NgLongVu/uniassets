using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class StructureOperations
{
    public async Task<StructureUnit[]> Tree(CurrentAccess actor, CancellationToken ct)
    {
        var scope = Scope(actor, "rooms.read");
        var units = await db.Units.AsNoTracking().OrderBy(x => x.Name).ToArrayAsync(ct);
        var accessible = units.Where(x => scope.AllUnits || scope.UnitIds.Contains(x.Id)).Select(x => x.Id).ToHashSet(StringComparer.Ordinal);
        var included = new HashSet<string>(accessible, StringComparer.Ordinal);
        var byId = units.ToDictionary(x => x.Id);
        foreach (var id in accessible)
        {
            var seen = new HashSet<string> { id };
            var parent = byId[id].ParentId;
            while (parent is not null && seen.Add(parent) && byId.TryGetValue(parent, out var ancestor))
            { included.Add(parent); parent = ancestor.ParentId; }
        }
        var counts = await db.Rooms.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId))
            .GroupBy(x => x.UnitId).Select(x => new { Id = x.Key, Count = x.Count() }).ToDictionaryAsync(x => x.Id, x => x.Count, ct);
        int Subtree(string id)
        {
            var seen = new HashSet<string>(); var queue = new Queue<string>(); queue.Enqueue(id); var count = 0;
            while (queue.TryDequeue(out var next))
            {
                if (!seen.Add(next)) continue;
                count += counts.GetValueOrDefault(next);
                foreach (var child in units.Where(x => x.ParentId == next)) queue.Enqueue(child.Id);
            }
            return count;
        }
        return units.Where(x => included.Contains(x.Id)).Select(x => new StructureUnit(x.Id, x.Name, x.Type, x.ParentId,
            x.Version, !accessible.Contains(x.Id), counts.GetValueOrDefault(x.Id), Subtree(x.Id))).ToArray();
    }

    public async Task<PageResult<RoomDirectoryRow>> Directory(CurrentAccess actor, ReportFilter filter, int page, int size, CancellationToken ct)
    {
        var rooms = await RoomQuery(actor, filter, ct);
        var canReadAssets = actor.HasPermission("assets.read");
        var assets = Scope(actor, "assets.read");
        return await Page(rooms.OrderBy(x => x.Code).ThenBy(x => x.Id).Select(room => new RoomDirectoryRow(room,
            db.StaffMembers.Where(s => s.Id == room.ResponsibleStaffId).Select(s => new RoomContact(s.Code, s.FullName, s.JobTitle,
                db.Users.Where(u => u.Id == s.UserId && u.IsActive).Select(u => u.Email).FirstOrDefault())).FirstOrDefault(),
            canReadAssets ? (int?)db.Assets.Count(a => a.RoomId == room.Id && (assets.AllUnits || assets.UnitIds.Contains(a.UnitId))) : null)), page, size, ct);
    }
}
