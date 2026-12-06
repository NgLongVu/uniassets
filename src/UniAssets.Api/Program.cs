using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Data.SqlClient;
using OpenIddict.Abstractions;
using OpenIddict.EntityFrameworkCore.Models;
using UniAssets.Api.Auth;
using UniAssets.Api.Setup;
using UniAssets.Application.Authorization;
using UniAssets.Infrastructure.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;
using static OpenIddict.Abstractions.OpenIddictConstants;

var builder = WebApplication.CreateBuilder(args);
var auth = builder.Configuration.GetSection("Auth").Get<AuthSettings>() ?? throw new InvalidOperationException("Thiếu Auth settings.");
auth.Validate(builder.Environment.IsDevelopment());
var keys = SigningKeys.Load(auth, builder.Environment);
builder.Services.AddSingleton(auth);
builder.Services.AddSingleton(keys);
builder.Services.AddSingleton(TimeProvider.System);
var connection = builder.Configuration.GetConnectionString("Main") ?? throw new InvalidOperationException("Thiếu ConnectionStrings:Main trong cấu hình hoặc biến môi trường ConnectionStrings__Main.");
builder.Services.AddDbContext<UniAssetsDbContext>(options => { DatabaseProvider.Configure(options, connection, builder.Configuration["Database:Provider"]); });
builder.Services.AddScoped<IAccessService, AccessService>();
builder.Services.AddScoped<UniAssets.Application.Operations.IDisposalOperations, UniAssets.Infrastructure.Operations.DisposalOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IWorkflowOperations, UniAssets.Infrastructure.Operations.WorkflowOperations>();
builder.Services.AddScoped<IUserAdministration, UserAdministration>();
builder.Services.AddScoped<UniAssets.Application.Operations.IAssetOperations, UniAssets.Infrastructure.Operations.AssetOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IReportOperations, UniAssets.Infrastructure.Operations.ReportOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IStructureOperations, UniAssets.Infrastructure.Operations.StructureOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IRepairOperations, UniAssets.Infrastructure.Operations.RepairOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.ITransferOperations, UniAssets.Infrastructure.Operations.TransferOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IPublicationOperations, UniAssets.Infrastructure.Operations.PublicationOperations>();
builder.Services.AddScoped<UniAssets.Application.Operations.IInventoryOperations, UniAssets.Infrastructure.Operations.InventoryOperations>();
var redisOptions = builder.Configuration.GetSection("Redis").Get<UniAssets.Infrastructure.Caching.RedisCacheOptions>() ?? new();
if (builder.Configuration["Redis:Namespace"] is null) redisOptions.Namespace = "uniassets:" + builder.Environment.EnvironmentName;
var sqlIdentity = new SqlConnectionStringBuilder(connection);
var databaseIdentity = "sqlserver:" + sqlIdentity.DataSource + "/" + sqlIdentity.InitialCatalog;
builder.Services.AddSingleton(provider => new UniAssets.Infrastructure.Caching.RedisReadCache(redisOptions,
    databaseIdentity, provider.GetRequiredService<ILogger<UniAssets.Infrastructure.Caching.RedisReadCache>>()));
builder.Services.AddSingleton<UniAssets.Application.Caching.IReadCache>(provider => provider.GetRequiredService<UniAssets.Infrastructure.Caching.RedisReadCache>());

builder.Services.AddIdentityCore<AppUser>(options =>
{
    options.User.RequireUniqueEmail = true;
    options.Password.RequiredLength = 12;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
}).AddEntityFrameworkStores<UniAssetsDbContext>().AddSignInManager().AddDefaultTokenProviders();
builder.Services.AddDataProtection().SetApplicationName("UniAssets")
    .PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(builder.Environment.ContentRootPath, ".local", "data-protection")));
builder.Services.Configure<SecurityStampValidatorOptions>(options =>
{
    options.ValidationInterval = TimeSpan.Zero;
    options.OnRefreshingPrincipal = context =>
    {
        // Identity rebuilds the principal on stamp validation; preserve our session binding.
        if (context.CurrentPrincipal?.FindFirst("sid") is { } sid && context.NewPrincipal?.Identity is ClaimsIdentity identity)
            identity.AddClaim(sid);
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
}).AddIdentityCookies();
builder.Services.ConfigureApplicationCookie(options =>
{
    options.Cookie.Name = "UniAssets.Identity";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = auth.AllowDevelopmentHttp ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.LoginPath = "/account/login";
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
});
builder.Services.AddAuthentication().AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new()
    {
        ValidateIssuer = true, ValidIssuer = auth.Issuer,
        ValidateAudience = true, ValidAudience = auth.Audience,
        ValidateIssuerSigningKey = true, IssuerSigningKey = new X509SecurityKey(keys.Signing),
        ValidateLifetime = true, RequireExpirationTime = true, RequireSignedTokens = true,
        ValidTypes = ["at+jwt"],
        ValidAlgorithms = [SecurityAlgorithms.RsaSha256], ClockSkew = TimeSpan.FromSeconds(15),
        NameClaimType = "name"
    };
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var subject = context.Principal?.FindFirstValue("sub");
            var authorizationId = context.Principal?.FindFirstValue("authorization_id");
            var tokenId = context.Principal?.GetTokenId();
            if (subject is null || !Guid.TryParse(context.Principal?.FindFirstValue("sid"), out var sid) || authorizationId is null || tokenId is null)
            { context.Fail("Phiên không hợp lệ."); return; }
            var access = await context.HttpContext.RequestServices.GetRequiredService<IAccessService>()
                .GetCurrentAsync(subject, sid, context.HttpContext.RequestAborted);
            // OpenIddict revokes token entries (not the authorization) on refresh reuse.
            // Read the actual token status to invalidate still-unexpired JWTs immediately.
            var db = context.HttpContext.RequestServices.GetRequiredService<UniAssetsDbContext>();
            var validToken = access is not null && await db.Set<OpenIddictEntityFrameworkCoreToken>().AsNoTracking()
                .AnyAsync(t => t.Id == tokenId && t.Subject == subject && t.Type == TokenTypeIdentifiers.AccessToken && t.Status == Statuses.Valid &&
                    t.Authorization != null && t.Authorization.Id == authorizationId && t.Authorization.Status == Statuses.Valid,
                    context.HttpContext.RequestAborted);
            if (!validToken)
            { context.Fail("Phiên đã hết hiệu lực."); return; }
            context.HttpContext.Items[CurrentActor.Key] = access;
        }
    };
});
builder.Services.AddOpenIddict().AddCore(options => { options.UseEntityFrameworkCore().UseDbContext<UniAssetsDbContext>(); options.DisableEntityCaching(); })
    .AddServer(options =>
    {
        options.SetIssuer(new Uri(auth.Issuer));
        options.SetAuthorizationEndpointUris("/connect/authorize").SetTokenEndpointUris("/connect/token");
        options.AllowAuthorizationCodeFlow().AllowRefreshTokenFlow().RequireProofKeyForCodeExchange();
        options.RegisterScopes(Scopes.OpenId, Scopes.Profile, Scopes.OfflineAccess, "uniassets_api");
        options.SetAccessTokenLifetime(TimeSpan.FromMinutes(10));
        options.SetRefreshTokenLifetime(TimeSpan.FromHours(8));
        options.DisableSlidingRefreshTokenExpiration();
        options.DisableAccessTokenEncryption(); // Signed JWTs consumed by JwtBearer, refresh tokens remain encrypted.
        options.AddSigningCertificate(keys.Signing).AddEncryptionCertificate(keys.Encryption);
        var host = options.UseAspNetCore().EnableAuthorizationEndpointPassthrough().EnableTokenEndpointPassthrough();
        if (auth.AllowDevelopmentHttp) host.DisableTransportSecurityRequirement();
    });
builder.Services.Configure<OpenIddict.Server.OpenIddictServerOptions>(options => options.RefreshTokenReuseLeeway = TimeSpan.Zero);
builder.Services.AddAuthorization(options => options.FallbackPolicy =
    new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme).RequireAuthenticatedUser().Build());
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddSingleton<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins(auth.WebOrigin).AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddRateLimiter(options =>
{
    var loginLimit = Math.Clamp(builder.Configuration.GetValue("RateLimits:LoginPerMinute", 10), 1, 1000);
    options.RejectionStatusCode = 429;
    options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new() { PermitLimit = loginLimit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<UniAssets.Api.Support.ApiExceptionHandler>();
builder.Services.AddControllersWithViews();
builder.Services.AddOpenApi();

var app = builder.Build();
if (args.Contains("--migrate") || args.Contains("--init-admin") || args.Contains("--seed-demo"))
{
    await DatabaseSetup.RunAsync(app.Services, builder.Configuration, app.Environment,
        initializeAdmin: args.Contains("--init-admin"),
        seedDemo: args.Contains("--seed-demo"));
    return;
}
app.UseExceptionHandler();
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    if (context.Request.Path.StartsWithSegments("/api") || context.Request.Path.StartsWithSegments("/account") || context.Request.Path.StartsWithSegments("/connect"))
        context.Response.Headers.CacheControl = "no-store";
    if (context.Request.Path.StartsWithSegments("/account"))
        context.Response.Headers.ContentSecurityPolicy = $"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' {auth.WebOrigin}; base-uri 'none'; frame-ancestors 'none'";
    await next();
});
app.UseStatusCodePages();
app.UseRouting();
app.UseCors();
app.UseRateLimiter();
// Serialize code/refresh redemption across instances before OpenIddict reads token state.
// A separate connection holds only the lock; OpenIddict keeps its own normal committed writes.
app.Use(async (context, next) =>
{
    if (context.Request.Path != "/connect/token") { await next(); return; }
    await using var tokenLock = new SqlConnection(connection);
    await tokenLock.OpenAsync(context.RequestAborted);
    await using var lockTransaction = (SqlTransaction)await tokenLock.BeginTransactionAsync(context.RequestAborted);
    await using var command = tokenLock.CreateCommand();
    command.Transaction = lockTransaction; command.CommandTimeout = 20;
    command.CommandText = DatabaseProvider.TransactionLock("token-redemption");
    await command.ExecuteNonQueryAsync(context.RequestAborted);
    await next();
});
app.UseAuthentication();
app.UseAuthorization();
if (app.Environment.IsDevelopment()) app.MapOpenApi().AllowAnonymous();
app.MapGet("/health/live", () => Results.Ok(new { status = "alive" })).AllowAnonymous();
app.MapGet("/health/ready", async (UniAssetsDbContext db, CancellationToken ct) =>
{
    try
    {
        var ready = await db.Database.CanConnectAsync(ct) && !(await db.Database.GetPendingMigrationsAsync(ct)).Any();
        return ready ? Results.Ok(new { status = "ready" }) : Results.Problem(statusCode: 503, title: "Cơ sở dữ liệu hoặc schema chưa sẵn sàng.");
    }
    catch { return Results.Problem(statusCode: 503, title: "Cơ sở dữ liệu chưa sẵn sàng."); }
}).AllowAnonymous();
app.MapGet("/api/v1/auth/me", (HttpContext context) => Results.Ok(CurrentActor.Get(context))).RequireAuthorization();
app.MapPost("/api/v1/auth/logout", async (HttpContext context, IAccessService access, SignInManager<AppUser> signIn, CancellationToken ct) =>
{
    var actor = CurrentActor.Get(context);
    await access.RevokeSessionAsync(actor.UserId, actor.SessionId, ct);
    await signIn.SignOutAsync();
    return Results.NoContent();
}).RequireAuthorization();
app.MapGet("/api/v1/units", async (HttpContext context, UniAssetsDbContext db, CancellationToken ct) =>
{
    var scope = CurrentActor.Get(context).Permissions.Single(x => x.Permission == "units.read");
    return Results.Ok(await db.Units.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.Id))
        .OrderBy(x => x.Name).Select(x => new { x.Id, x.Name, x.Type, x.ParentId, x.Version }).ToArrayAsync(ct));
}).RequireAuthorization("permission:units.read");
app.MapControllers();
app.Run();

public partial class Program;
