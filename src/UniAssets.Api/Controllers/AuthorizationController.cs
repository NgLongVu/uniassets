using System.Security.Claims;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using UniAssets.Application.Authorization;
using UniAssets.Api.Auth;
using UniAssets.Infrastructure.Identity;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace UniAssets.Api.Controllers;

[AllowAnonymous, ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthorizationController(IAccessService access, IOpenIddictApplicationManager applications,
    IOpenIddictAuthorizationManager authorizations, AuthSettings settings) : Controller
{
    private const string Scheme = OpenIddictServerAspNetCoreDefaults.AuthenticationScheme;

    [HttpGet("/connect/authorize")]
    public async Task<IActionResult> Authorize(CancellationToken ct)
    {
        var request = HttpContext.GetOpenIddictServerRequest() ?? throw new InvalidOperationException("Missing OIDC request.");
        var cookie = await HttpContext.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var subject = cookie.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        var actor = subject is not null && Guid.TryParse(cookie.Principal?.FindFirstValue("sid"), out var sid)
            ? await access.GetCurrentAsync(subject, sid, ct) : null;
        var previousSession = TempData.Peek("OidcPromptLoginSession") as string;
        var forceLogin = request.HasPromptValue(PromptValues.Login) || request.MaxAge is 0;
        var needsFreshLogin = forceLogin && (previousSession is null || previousSession == actor?.SessionId.ToString());
        var tooOld = request.MaxAge is > 0 && (cookie.Properties?.IssuedUtc is not { } issued ||
            DateTimeOffset.UtcNow - issued > TimeSpan.FromSeconds(request.MaxAge.Value));
        if (actor is null || needsFreshLogin || tooOld)
        {
            if (request.HasPromptValue(PromptValues.None)) return Reject(Errors.LoginRequired);
            if (forceLogin) TempData["OidcPromptLoginSession"] = actor?.SessionId.ToString() ?? "none";
            return Challenge(new AuthenticationProperties { RedirectUri = Request.Path + Request.QueryString }, IdentityConstants.ApplicationScheme);
        }
        TempData.Remove("OidcPromptLoginSession");

        var app = await applications.FindByClientIdAsync(request.ClientId!, ct) ?? throw new InvalidOperationException("Missing client.");
        var identity = new ClaimsIdentity(TokenValidationParameters.DefaultAuthenticationType, Claims.Name, Claims.Role);
        identity.SetClaim(Claims.Subject, actor.UserId).SetClaim(Claims.Name, actor.FullName).SetClaim("sid", actor.SessionId.ToString());
        identity.SetScopes(request.GetScopes());
        identity.SetResources(settings.Audience);
        // One authorization per code flow: replay detection revokes this token family, not an unrelated login.
        var authorization = await authorizations.CreateAsync(identity, actor.UserId,
            (await applications.GetIdAsync(app, ct))!, AuthorizationTypes.AdHoc, identity.GetScopes(), ct);
        var authorizationId = (await authorizations.GetIdAsync(authorization, ct))!;
        identity.SetAuthorizationId(authorizationId).SetClaim("authorization_id", authorizationId);
        SetDestinations(identity);
        return SignIn(new ClaimsPrincipal(identity), Scheme);
    }

    [HttpPost("/connect/token"), IgnoreAntiforgeryToken]
    public async Task<IActionResult> Exchange(CancellationToken ct)
    {
        var request = HttpContext.GetOpenIddictServerRequest() ?? throw new InvalidOperationException("Missing OIDC request.");
        if (!request.IsAuthorizationCodeGrantType() && !request.IsRefreshTokenGrantType()) return Reject(Errors.UnsupportedGrantType);
        var result = await HttpContext.AuthenticateAsync(Scheme);
        var subject = result.Principal?.GetClaim(Claims.Subject);
        if (!result.Succeeded || subject is null || !Guid.TryParse(result.Principal?.GetClaim("sid"), out var sid)) return Reject(Errors.InvalidGrant);
        var actor = await access.GetCurrentAsync(subject, sid, ct);
        if (actor is null) return Reject(Errors.InvalidGrant);
        var identity = new ClaimsIdentity(result.Principal!.Claims, TokenValidationParameters.DefaultAuthenticationType, Claims.Name, Claims.Role);
        identity.SetClaim(Claims.Name, actor.FullName);
        SetDestinations(identity);
        return SignIn(new ClaimsPrincipal(identity), Scheme);
    }

    private ForbidResult Reject(string error) => Forbid(new AuthenticationProperties(new Dictionary<string, string?>
    {
        [OpenIddictServerAspNetCoreConstants.Properties.Error] = error,
        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Phiên hoặc yêu cầu xác thực không hợp lệ."
    }), Scheme);

    private static void SetDestinations(ClaimsIdentity identity) => identity.SetDestinations(claim => claim.Type switch
    {
        Claims.Subject or Claims.Name => [Destinations.AccessToken, Destinations.IdentityToken],
        "sid" or "authorization_id" => [Destinations.AccessToken],
        _ => []
    });
}
