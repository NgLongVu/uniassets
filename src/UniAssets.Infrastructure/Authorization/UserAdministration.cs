using System.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Infrastructure.Authorization;

public sealed class UserAdministration(UniAssetsDbContext db, UserManager<AppUser> users) : IUserAdministration
{
    private static bool Admin(CurrentAccess actor) => actor.Roles.Any(x => x.RoleCode == "admin" && x.ScopeType == "all");
    private static void Require(CurrentAccess actor, string permission)
    { if (!actor.HasPermission(permission)) throw new BusinessError(403, "Bạn chưa được cấp quyền thực hiện thao tác này."); }
    private IQueryable<AppUser> Visible(CurrentAccess actor, string permission)
    {
        var scope = actor.Permissions.SingleOrDefault(x => x.Permission == permission);
        if (scope is null) return db.Users.Where(_ => false);
        return db.Users.Where(u => scope.AllUnits || db.RoleGrants.Any(g => g.UserId == u.Id && g.UnitId != null && scope.UnitIds.Contains(g.UnitId)));
    }
    public async Task<PageResult<UserView>> ListAsync(CurrentAccess actor, string? search, int page, int pageSize, CancellationToken ct)
    {
        Require(actor, "users.read");
        page = Math.Clamp(page, 1, 100000); pageSize = Math.Clamp(pageSize, 1, 100);
        var query = Visible(actor, "users.read").AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search)) { var term = search.Trim().ToUpperInvariant(); query = query.Where(x => x.NormalizedEmail!.Contains(term) || x.FullName.ToUpper().Contains(term)); }
        var total = await query.CountAsync(ct);
        var rows = await query.OrderBy(x => x.Email).Skip((page - 1) * pageSize).Take(pageSize).ToArrayAsync(ct);
        var ids = rows.Select(x => x.Id).ToArray();
        var grants = await db.RoleGrants.AsNoTracking().Include(x => x.Role).Where(x => ids.Contains(x.UserId)).ToArrayAsync(ct);
        return new(rows.Select(u => View(u, grants.Where(g => g.UserId == u.Id))).ToArray(), total, page, pageSize);
    }
    public async Task<UserView> CreateAsync(CurrentAccess actor, UserCreateInput input, CancellationToken ct)
    {
        Require(actor, "users.create");
        // Unassigned users have no unit scope. Only global user administrators may create them.
        if (!actor.Permissions.Any(x => x.Permission == "users.create" && x.AllUnits)) throw new BusinessError(403, "Tạo tài khoản chưa cấp quyền cần quyền quản lý toàn trường.");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var email = input.Email.Trim().ToLowerInvariant();
        var user = new AppUser { UserName = email, Email = email, FullName = Name(input.FullName) };
        Check(await users.CreateAsync(user, input.Password));
        Audit(actor, "users.create", user.Id, "Tạo tài khoản chưa cấp quyền");
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return View(user, []);
    }
    public async Task<UserView> ProfileAsync(CurrentAccess actor, string id, UserProfileInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var user = await Target(actor, id, input.Version, "users.update", ct);
        user.FullName = Name(input.FullName); Check(await users.UpdateAsync(user));
        Audit(actor, "users.update", id, "Cập nhật họ tên");
        await db.SaveChangesAsync(ct); var result = await ViewAsync(user, ct); await tx.CommitAsync(ct); return result;
    }
    public async Task<UserView> ActiveAsync(CurrentAccess actor, string id, UserActiveInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var user = await Target(actor, id, input.Version, "users.disable", ct);
        if (id == actor.UserId) throw new BusinessError(409, "Không thể tự khóa hoặc thay trạng thái tài khoản đang dùng.");
        if (!input.IsActive) await PreserveAdmin(user, ct);
        user.IsActive = input.IsActive;
        Check(await users.UpdateSecurityStampAsync(user));
        await Revoke(id, ct);
        Audit(actor, "users.disable", id, input.IsActive ? "Mở tài khoản" : "Khóa tài khoản");
        await db.SaveChangesAsync(ct); var result = await ViewAsync(user, ct); await tx.CommitAsync(ct); return result;
    }
    public async Task PasswordAsync(CurrentAccess actor, string id, UserPasswordInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var user = await Target(actor, id, input.Version, "users.update", ct);
        if (!Admin(actor)) throw new BusinessError(403, "Chỉ quản trị viên được đặt lại mật khẩu.");
        var token = await users.GeneratePasswordResetTokenAsync(user);
        Check(await users.ResetPasswordAsync(user, token, input.Password));
        user.LockoutEnd = null; user.AccessFailedCount = 0; Check(await users.UpdateAsync(user));
        await Revoke(id, ct);
        Audit(actor, "users.password", id, "Đặt lại mật khẩu và thu hồi các phiên");
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }
    public async Task<UserView> GrantsAsync(CurrentAccess actor, string id, UserGrantsInput input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var user = await Target(actor, id, input.Version, "users.assign_role", ct);
        if (!Admin(actor)) throw new BusinessError(403, "Chỉ quản trị viên toàn trường được cấp vai trò.");
        if (input.Grants is null || input.Grants.Length > 30) throw new BusinessError(400, "Danh sách cấp quyền không hợp lệ.");
        if (input.Grants.Distinct().Count() != input.Grants.Length) throw new BusinessError(400, "Vai trò bị cấp trùng.");
        var units = await db.Units.Select(x => x.Id).ToArrayAsync(ct);
        var roles = await db.Roles.Select(x => x.Code).ToArrayAsync(ct);
        foreach (var grant in input.Grants)
            if (!roles.Contains(grant.RoleCode) || grant.Scope is not (ScopeType.All or ScopeType.Self or ScopeType.Subtree) ||
                (grant.Scope == ScopeType.All ? grant.UnitId is not null : grant.UnitId is null || !units.Contains(grant.UnitId)) ||
                (grant.RoleCode == "admin" && grant.Scope != ScopeType.All))
                throw new BusinessError(400, "Vai trò, đơn vị hoặc phạm vi cấp quyền không hợp lệ.");
        if (!input.Grants.Any(g => g.RoleCode == "admin" && g.Scope == ScopeType.All)) await PreserveAdmin(user, ct);
        var old = await db.RoleGrants.Where(x => x.UserId == id).ToArrayAsync(ct);
        db.RoleGrants.RemoveRange(old);
        // Flush deletes before inserting an unchanged grant to respect the unique index.
        await db.SaveChangesAsync(ct);
        db.RoleGrants.AddRange(input.Grants.Select(g => new RoleGrant { UserId = id, RoleCode = g.RoleCode, UnitId = g.UnitId, Scope = g.Scope }));
        Check(await users.UpdateAsync(user));
        Audit(actor, "users.assign_role", id, System.Text.Json.JsonSerializer.Serialize(input.Grants));
        await db.SaveChangesAsync(ct); var result = await ViewAsync(user, ct); await tx.CommitAsync(ct); return result;
    }
    public async Task DeleteAsync(CurrentAccess actor, string id, string version, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var user = await Target(actor, id, version, "users.delete", ct);
        if (!Admin(actor) || id == actor.UserId) throw new BusinessError(403, "Không được xóa tài khoản này.");
        await PreserveAdmin(user, ct);
        if (await db.StaffMembers.AnyAsync(x => x.UserId == id, ct)) throw new BusinessError(409, "Tài khoản đang liên kết hồ sơ nhân sự phụ trách phòng. Hãy gỡ liên kết hoặc khóa tài khoản.");
        if (await db.AuditEntries.AnyAsync(x => x.ActorId == id, ct)) throw new BusinessError(409, "Tài khoản đã có lịch sử thao tác. Hãy khóa để giữ dữ liệu.");
        await Revoke(id, ct); Check(await users.DeleteAsync(user));
        Audit(actor, "users.delete", id, "Xóa tài khoản chưa có lịch sử thao tác");
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }
    public async Task<RoleView[]> RolesAsync(CurrentAccess actor, CancellationToken ct)
    {
        if (!actor.HasPermission("users.read") && !actor.HasPermission("users.assign_role") && !actor.HasPermission("roles.manage")) throw new BusinessError(403, "Không có quyền đọc vai trò.");
        return await db.Roles.AsNoTracking().OrderBy(x => x.Code).Select(x => new RoleView(x.Code, x.Name, x.Permissions.Select(p => p.Permission).Order().ToArray())).ToArrayAsync(ct);
    }
    public async Task<RoleView> PermissionsAsync(CurrentAccess actor, string code, RolePermissionsInput input, CancellationToken ct)
    {
        Require(actor, "roles.manage"); Require(actor, "permissions.manage");
        if (!Admin(actor)) throw new BusinessError(403, "Chỉ quản trị viên toàn trường được cấu hình quyền.");
        if (code == "admin") throw new BusinessError(409, "Không thay quyền của vai trò quản trị hệ thống.");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await SecurityLock(ct);
        var role = await db.Roles.Include(x => x.Permissions).SingleOrDefaultAsync(x => x.Code == code, ct) ?? throw new BusinessError(404, "Không tìm thấy vai trò.");
        var known = await db.Roles.Where(x => x.Code == "admin").SelectMany(x => x.Permissions).Select(x => x.Permission).ToArrayAsync(ct);
        if (input.Permissions is null || input.Permissions.Any(p => !known.Contains(p)) || input.Permissions.Distinct().Count() != input.Permissions.Length)
            throw new BusinessError(400, "Danh sách quyền không hợp lệ.");
        // Delegating account security through a non-admin role would bypass target protections.
        if (input.Permissions.Any(p => p is "roles.manage" or "permissions.manage" or "users.assign_role" or "users.delete"))
            throw new BusinessError(400, "Quyền quản trị bảo mật chỉ dành cho vai trò admin.");
        db.RemoveRange(role.Permissions); await db.SaveChangesAsync(ct);
        role.Permissions = input.Permissions.Select(p => new RolePermission { RoleCode = code, Permission = p }).ToList();
        Audit(actor, "roles.permissions", code, string.Join(",", input.Permissions));
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return new(code, role.Name, input.Permissions);
    }
    private async Task<AppUser> Target(CurrentAccess actor, string id, string version, string permission, CancellationToken ct)
    {
        Require(actor, permission);
        var user = await Visible(actor, permission).SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy tài khoản trong phạm vi.");
        var grants = await db.RoleGrants.Where(x => x.UserId == id).ToArrayAsync(ct);
        if (grants.Any(x => x.RoleCode == "admin") && !Admin(actor)) throw new BusinessError(403, "Không được thay đổi tài khoản quản trị viên.");
        if (id != actor.UserId && grants.Any(x => x.RoleCode == "manager") && !Admin(actor)) throw new BusinessError(403, "Không được thay đổi hoặc khóa tài khoản quản lý ngang cấp.");
        var scope = actor.Permissions.Single(x => x.Permission == permission);
        if (!scope.AllUnits && grants.Any(g => g.Scope == ScopeType.All || g.UnitId is null || !scope.Allows(g.UnitId)))
            throw new BusinessError(403, "Tài khoản có quyền ngoài phạm vi quản lý của bạn.");
        if (string.IsNullOrEmpty(version) || user.ConcurrencyStamp != version) throw new BusinessError(409, "Tài khoản đã thay đổi. Hãy tải lại.");
        return user;
    }
    private async Task PreserveAdmin(AppUser user, CancellationToken ct)
    {
        if (await db.RoleGrants.AnyAsync(g => g.UserId == user.Id && g.RoleCode == "admin" && g.Scope == ScopeType.All, ct) && user.IsActive &&
            !await db.Users.AnyAsync(u => u.Id != user.Id && u.IsActive && db.RoleGrants.Any(g => g.UserId == u.Id && g.RoleCode == "admin" && g.Scope == ScopeType.All), ct))
            throw new BusinessError(409, "Phải giữ ít nhất một quản trị viên hoạt động.");
    }
    private async Task Revoke(string id, CancellationToken ct) => _ = await db.AuthSessions.Where(x => x.UserId == id && x.RevokedAt == null)
        .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, DateTimeOffset.UtcNow), ct);
    private Task SecurityLock(CancellationToken ct) => db.Database.ExecuteSqlRawAsync(DatabaseProvider.TransactionLock("security"), ct);
    private static string Name(string name) => string.IsNullOrWhiteSpace(name) || name.Trim().Length is < 2 or > 150
        ? throw new BusinessError(400, "Họ tên phải có 2–150 ký tự.") : name.Trim();
    private static void Check(IdentityResult result)
    { if (!result.Succeeded) throw new BusinessError(result.Errors.Any(x => x.Code == "ConcurrencyFailure") ? 409 : 400, string.Join(" ", result.Errors.Select(x => x.Description))); }
    private void Audit(CurrentAccess actor, string action, string id, string detail) => db.AuditEntries.Add(new() { ActorId = actor.UserId, Action = action, EntityType = "User", EntityId = id, Detail = detail });
    private async Task<UserView> ViewAsync(AppUser user, CancellationToken ct) => View(user, await db.RoleGrants.Include(x => x.Role).Where(x => x.UserId == user.Id).ToArrayAsync(ct));
    private static UserView View(AppUser u, IEnumerable<RoleGrant> grants) => new(u.Id, u.Email!, u.FullName, u.IsActive, u.CreatedAt, u.ConcurrencyStamp!,
        grants.Select(g => new RoleAssignment(g.RoleCode, g.Role.Name, g.UnitId, g.Scope.ToString().ToLowerInvariant())).ToArray());
}
