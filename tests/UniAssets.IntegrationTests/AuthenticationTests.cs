using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using UniAssets.Api.Auth;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests(OidcFixture fixture) : IClassFixture<OidcFixture>
{
    [Fact]
    public async Task BrowserLoginAndLogoutUseRealApiAndDoNotPersistTokens()
    {
        var user = await fixture.CreateUserAsync("admin", null, ScopeType.All);
        var intakeSource = await IntakeSource("TRUONG");
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "UniAssets.sln"))) directory = directory.Parent;
        var root = directory!.FullName;
        var localNode = Path.Combine(root, ".tools", "node-v24.22.2-win-x64", "node.exe");
        var start = new System.Diagnostics.ProcessStartInfo(File.Exists(localNode) ? localNode : "node")
        {
            WorkingDirectory = Path.Combine(root, "web"), UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        start.ArgumentList.Add(Path.Combine(root, "web", "tests", "auth-smoke.cjs"));
        start.Environment["UNIASSETS_E2E_INTAKE_SOURCE"] = intakeSource.Name;
        start.Environment["UNIASSETS_E2E_EMAIL"] = user.Email;
        start.Environment["UNIASSETS_E2E_PASSWORD"] = user.Password;
        using var process = System.Diagnostics.Process.Start(start)!;
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(180));
        try { await process.WaitForExitAsync(timeout.Token); }
        catch { process.Kill(entireProcessTree: true); throw; }
        Assert.True(process.ExitCode == 0, await stdout + "\n" + await stderr);
    }

    [Fact]
    public async Task ConcurrentRefreshCannotIssueTwoIndependentValidTokenFamilies()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        var refresh = tokens.GetProperty("refresh_token").GetString()!;
        var results = await Task.WhenAll(OidcFixture.RefreshAsync(client, refresh), OidcFixture.RefreshAsync(client, refresh));
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.BadRequest);
        foreach (var response in results) response.Dispose();
    }

    [Fact]
    public async Task UnitApiHonorsSelfAndRecomputesSubtreeAfterGrantChanges()
    {
        var prefix = "U_" + Guid.NewGuid().ToString("N");
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.Units.AddRange(new Unit { Id = prefix, Name = "Khoa kiểm thử", ParentId = "TRUONG" },
                new Unit { Id = prefix + "_CHILD", Name = "Bộ môn kiểm thử", ParentId = prefix });
            await db.SaveChangesAsync();
        }
        var user = await fixture.CreateUserAsync(scopeType: ScopeType.Self);
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var before = await client.GetFromJsonAsync<JsonElement[]>("/api/v1/units");
        Assert.Equal("TRUONG", Assert.Single(before!).GetProperty("id").GetString());
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>().RoleGrants.Where(x => x.UserId == user.UserId)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.UnitId, prefix).SetProperty(x => x.Scope, ScopeType.Subtree));
        var after = await client.GetFromJsonAsync<JsonElement[]>("/api/v1/units");
        Assert.Equal(2, after!.Length);
        Assert.All(after, x => Assert.StartsWith(prefix, x.GetProperty("id").GetString()));
    }

    [Fact]
    public async Task ProtectedApiReturns401WithoutRedirectAndLoginRequiresAntiforgery()
    {
        using var client = fixture.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/v1/auth/logout", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/account/login", new FormUrlEncodedContent(new Dictionary<string, string>
        { ["Email"] = "someone@example.invalid", ["Password"] = "not-a-real-password", ["ReturnUrl"] = "/" }))).StatusCode);
    }

    [Fact]
    public async Task PkceLoginReturnsSignedJwtAndMeHasScopedPermissionsWithoutSecrets()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        var token = tokens.GetProperty("access_token").GetString()!;
        Assert.Equal(3, token.Split('.').Length);
        Assert.True(tokens.GetProperty("expires_in").GetInt32() <= 600);
        OidcFixture.Bearer(client, token);
        var me = await client.GetAsync("/api/v1/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        Assert.True(me.Headers.CacheControl?.NoStore);
        var json = await me.Content.ReadAsStringAsync();
        Assert.DoesNotContain("password", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("securityStamp", json, StringComparison.OrdinalIgnoreCase);
        var actor = JsonDocument.Parse(json).RootElement;
        Assert.Equal(user.UserId, actor.GetProperty("userId").GetString());
        Assert.Contains(actor.GetProperty("permissions").EnumerateArray(), p => p.GetProperty("permission").GetString() == "assets.read");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/units")).StatusCode);
    }

    [Fact]
    public async Task WrongVerifierAndReplayedCodeCannotIssueTokens()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var verifier = OidcFixture.Verifier();
        var code = await fixture.LoginForCodeAsync(client, user.Email, user.Password, verifier);
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.ExchangeAsync(client, code, OidcFixture.Verifier())).StatusCode);
        // Use a fresh flow after the rejected exchange: a failed attempt may consume/revoke a code.
        verifier = OidcFixture.Verifier();
        var next = await client.GetAsync(OidcFixture.AuthorizeUrl(verifier));
        var values = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(next.Headers.Location!.Query);
        code = values["code"].ToString();
        Assert.Equal(HttpStatusCode.OK, (await OidcFixture.ExchangeAsync(client, code, verifier)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.ExchangeAsync(client, code, verifier)).StatusCode);
    }

    [Fact]
    public async Task RefreshRotatesAndReuseInvalidatesTheAuthorizationFamily()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        var oldRefresh = tokens.GetProperty("refresh_token").GetString()!;
        var refreshed = await OidcFixture.RefreshAsync(client, oldRefresh);
        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        var next = await refreshed.Content.ReadFromJsonAsync<JsonElement>();
        Assert.NotEqual(oldRefresh, next.GetProperty("refresh_token").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.RefreshAsync(client, oldRefresh)).StatusCode);
        OidcFixture.Bearer(client, next.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.RefreshAsync(client, next.GetProperty("refresh_token").GetString()!)).StatusCode);
    }

    [Fact]
    public async Task LogoutImmediatelyRejectsStillUnexpiredAccessAndRefresh()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/v1/auth/logout", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.RefreshAsync(client, tokens.GetProperty("refresh_token").GetString()!)).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DisablingUserOrChangingPasswordStampInvalidatesExistingTokens(bool changeStamp)
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            if (changeStamp) await db.Users.Where(x => x.Id == user.UserId).ExecuteUpdateAsync(s => s.SetProperty(x => x.SecurityStamp, Guid.NewGuid().ToString()));
            else await db.Users.Where(x => x.Id == user.UserId).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false));
        }
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await OidcFixture.RefreshAsync(client, tokens.GetProperty("refresh_token").GetString()!)).StatusCode);
    }

    [Fact]
    public async Task RoleChangesApplyOnNextRequestAndMissingPermissionReturns403()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/units")).StatusCode);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>().RoleGrants.Where(x => x.UserId == user.UserId).ExecuteDeleteAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/units")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task WrongIssuerAudienceExpirySignatureAndMissingSessionAreRejected()
    {
        var user = await fixture.CreateUserAsync();
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        var original = new JwtSecurityTokenHandler().ReadJwtToken(tokens.GetProperty("access_token").GetString());
        var key = fixture.Factory.Services.GetRequiredService<SigningKeys>();
        var credentials = new SigningCredentials(new X509SecurityKey(key.Signing), SecurityAlgorithms.RsaSha256);
        foreach (var kind in new[] { "valid-control", "issuer", "audience", "expiry", "signature", "session" })
        {
            var claims = original.Claims.Where(x => x.Type is not ("iss" or "aud" or "exp" or "nbf" or "iat" or "jti")).ToList();
            if (kind == "session") claims.RemoveAll(x => x.Type == "sid");
            var jwt = new JwtSecurityToken(kind == "issuer" ? "https://wrong.invalid/" : "http://127.0.0.1:5180/",
                kind == "audience" ? "wrong-api" : "uniassets-api", claims,
                notBefore: DateTime.UtcNow.AddHours(-1), expires: kind == "expiry" ? DateTime.UtcNow.AddMinutes(-1) : DateTime.UtcNow.AddMinutes(5), signingCredentials: credentials);
            jwt.Header["typ"] = "at+jwt";
            var serialized = new JwtSecurityTokenHandler().WriteToken(jwt);
            if (kind == "signature") serialized = serialized[..(serialized.LastIndexOf('.') + 1)] + Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(new byte[384]);
            OidcFixture.Bearer(client, serialized);
            Assert.Equal(kind == "valid-control" ? HttpStatusCode.OK : HttpStatusCode.Unauthorized,
                (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        }
    }

    [Fact]
    public async Task AuthorizationRejectsMissingPkceAndUnregisteredRedirect()
    {
        using var client = fixture.Client();
        var pkce = await client.GetAsync(OidcFixture.AuthorizeUrl(OidcFixture.Verifier(), pkce: false));
        Assert.Equal(HttpStatusCode.BadRequest, pkce.StatusCode);
        Assert.Contains("invalid_request", await pkce.Content.ReadAsStringAsync());
        var redirect = await client.GetAsync(OidcFixture.AuthorizeUrl(OidcFixture.Verifier(), "https://attacker.invalid/callback"));
        Assert.Equal(HttpStatusCode.BadRequest, redirect.StatusCode);
        Assert.Null(redirect.Headers.Location);
    }
}
