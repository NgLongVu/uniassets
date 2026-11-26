using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using UniAssets.Api.Auth;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Api.Controllers;

[AllowAnonymous, ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AccountController(UserManager<AppUser> users, SignInManager<AppUser> signIn, UniAssetsDbContext db,
    TimeProvider clock) : Controller
{
    [HttpGet("/account/login")]
    public IActionResult Login(string? returnUrl)
    {
        ModelState.Remove(nameof(LoginInput.ReturnUrl));
        return View(new LoginInput { ReturnUrl = Url.IsLocalUrl(returnUrl) ? returnUrl! : "/" });
    }

    [HttpPost("/account/login"), ValidateAntiForgeryToken, EnableRateLimiting("login")]
    public async Task<IActionResult> Login(LoginInput input, CancellationToken ct)
    {
        if (!Url.IsLocalUrl(input.ReturnUrl)) return BadRequest();
        if (!ModelState.IsValid) return View(input);
        var email = input.Email.Trim().ToLowerInvariant();
        var user = await users.FindByEmailAsync(email);
        var result = user is { IsActive: true }
            ? await signIn.CheckPasswordSignInAsync(user, input.Password, lockoutOnFailure: true)
            : Microsoft.AspNetCore.Identity.SignInResult.Failed;
        if (!result.Succeeded || user is null)
        {
            ModelState.AddModelError("", "Email hoặc mật khẩu không đúng, hoặc tài khoản chưa được phép đăng nhập.");
            return View(input);
        }
        var now = clock.GetUtcNow();
        var session = new AuthSession { UserId = user.Id, SecurityStamp = user.SecurityStamp!, CreatedAt = now, ExpiresAt = now.AddHours(8) };
        db.AuthSessions.Add(session);
        await db.SaveChangesAsync(ct);
        await signIn.SignInWithClaimsAsync(user, new AuthenticationProperties { IsPersistent = false, ExpiresUtc = session.ExpiresAt },
            [new Claim("sid", session.Id.ToString())]);
        return LocalRedirect(input.ReturnUrl);
    }
}
