using System.ComponentModel.DataAnnotations;
using UniAssets.Domain.Authorization;

namespace UniAssets.Application.Authorization;

public sealed record GrantInput([Required] string RoleCode, string? UnitId, ScopeType Scope);
public sealed record UserCreateInput(
    [Required, EmailAddress, MaxLength(256)] string Email,
    [Required, StringLength(150, MinimumLength = 2)] string FullName,
    [Required, StringLength(128, MinimumLength = 12)] string Password);
public sealed record UserProfileInput([Required, StringLength(150, MinimumLength = 2)] string FullName, [Required] string Version);
public sealed record UserActiveInput(bool IsActive, [Required] string Version);
public sealed record UserPasswordInput([Required, StringLength(128, MinimumLength = 12)] string Password, [Required] string Version);
public sealed record UserGrantsInput([Required, MaxLength(30)] GrantInput[] Grants, [Required] string Version);
public sealed record UserView(string Id, string Email, string FullName, bool IsActive, DateTimeOffset CreatedAt,
    string Version, RoleAssignment[] Grants);
public sealed record RoleView(string Code, string Name, string[] Permissions);
public sealed record RolePermissionsInput([Required, MaxLength(100)] string[] Permissions);

public interface IUserAdministration
{
    Task<PageResult<UserView>> ListAsync(CurrentAccess actor, string? search, int page, int pageSize, CancellationToken ct);
    Task<UserView> CreateAsync(CurrentAccess actor, UserCreateInput input, CancellationToken ct);
    Task<UserView> ProfileAsync(CurrentAccess actor, string id, UserProfileInput input, CancellationToken ct);
    Task<UserView> ActiveAsync(CurrentAccess actor, string id, UserActiveInput input, CancellationToken ct);
    Task PasswordAsync(CurrentAccess actor, string id, UserPasswordInput input, CancellationToken ct);
    Task<UserView> GrantsAsync(CurrentAccess actor, string id, UserGrantsInput input, CancellationToken ct);
    Task DeleteAsync(CurrentAccess actor, string id, string version, CancellationToken ct);
    Task<RoleView[]> RolesAsync(CurrentAccess actor, CancellationToken ct);
    Task<RoleView> PermissionsAsync(CurrentAccess actor, string code, RolePermissionsInput input, CancellationToken ct);
}
