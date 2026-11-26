using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using UniAssets.Application.Authorization;

namespace UniAssets.Api.Auth;

public static class CurrentActor
{
    public const string Key = "UniAssets.CurrentAccess";
    public static CurrentAccess Get(HttpContext context) => (CurrentAccess)context.Items[Key]!;
}

public sealed record PermissionRequirement(string Permission) : IAuthorizationRequirement;

public sealed class PermissionHandler : AuthorizationHandler<PermissionRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (context.Resource is HttpContext http && http.Items[CurrentActor.Key] is CurrentAccess actor && actor.HasPermission(requirement.Permission))
            context.Succeed(requirement);
        return Task.CompletedTask;
    }
}

public sealed class PermissionPolicyProvider(Microsoft.Extensions.Options.IOptions<AuthorizationOptions> options)
    : DefaultAuthorizationPolicyProvider(options)
{
    public override Task<AuthorizationPolicy?> GetPolicyAsync(string name) => name.StartsWith("permission:", StringComparison.Ordinal)
        ? Task.FromResult<AuthorizationPolicy?>(new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
            .RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(name[11..])).Build())
        : base.GetPolicyAsync(name);
}
