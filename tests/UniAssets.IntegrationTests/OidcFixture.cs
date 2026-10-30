using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using UniAssets.Api.Setup;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed class OidcFixture : IAsyncLifetime
{
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public string Connection { get; private set; } = "";
    private string adminConnection = "";
    private readonly string database = "uniassets_test_" + Guid.NewGuid().ToString("N");
    private string? previousConnection;
    private string? previousEnvironment;
    private string? previousRateLimit;
    public RedisTestServer Redis { get; private set; } = null!;
    private readonly Dictionary<string, string?> previousRedis = new();

    public async Task InitializeAsync()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "UniAssets.sln"))) root = root.Parent;
        var configured = Environment.GetEnvironmentVariable("UNIassets_TEST_POSTGRES");
        if (configured is null)
        {
            var configFile = Path.Combine(root!.FullName, ".local", "development.json");
            if (!File.Exists(configFile)) throw new InvalidOperationException("Test requires real PostgreSQL. Run tools/start-postgres.ps1 or set UNIassets_TEST_POSTGRES to an isolated server with CREATEDB permission.");
            using var local = JsonDocument.Parse(await File.ReadAllTextAsync(configFile));
            var c = local.RootElement;
            configured = new NpgsqlConnectionStringBuilder { Host = "127.0.0.1", Port = c.GetProperty("port").GetInt32(),
                Username = c.GetProperty("username").GetString(), Password = c.GetProperty("password").GetString(), Database = "postgres" }.ConnectionString;
        }
        var connection = new NpgsqlConnectionStringBuilder(configured) { Database = "postgres" };
        adminConnection = connection.ConnectionString;
        await using (var admin = new NpgsqlConnection(adminConnection))
        {
            await admin.OpenAsync();
            await using var command = new NpgsqlCommand($"CREATE DATABASE {database}", admin);
            await command.ExecuteNonQueryAsync();
        }
        connection.Database = database; Connection = connection.ConnectionString;
        previousConnection = Environment.GetEnvironmentVariable("ConnectionStrings__Main");
        previousEnvironment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        previousRateLimit = Environment.GetEnvironmentVariable("RateLimits__LoginPerMinute");
        Environment.SetEnvironmentVariable("ConnectionStrings__Main", Connection);
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Development");
        Environment.SetEnvironmentVariable("RateLimits__LoginPerMinute", "100");
        foreach (var key in new[] { "Redis__Enabled", "Redis__Connection", "Redis__Namespace" }) previousRedis[key] = Environment.GetEnvironmentVariable(key);
        Redis = new RedisTestServer(root!.FullName); await Redis.Start();
        Environment.SetEnvironmentVariable("Redis__Enabled", "true");
        Environment.SetEnvironmentVariable("Redis__Connection", Redis.Connection);
        Environment.SetEnvironmentVariable("Redis__Namespace", "uniassets:test:" + database);
        Factory = new WebApplicationFactory<Program>();
        Factory.UseKestrel(5180);
        await DatabaseSetup.RunAsync(Factory.Services, Factory.Services.GetRequiredService<IConfiguration>(), false);
    }

    public HttpClient Client() => new(new HttpClientHandler { AllowAutoRedirect = false, CookieContainer = new CookieContainer() })
    { BaseAddress = new Uri("http://127.0.0.1:5180") };

    public async Task<(string UserId, string Email, string Password)> CreateUserAsync(string? role = "faculty", string? unit = "TRUONG", ScopeType scopeType = ScopeType.Subtree)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var email = Guid.NewGuid().ToString("N") + "@example.invalid";
        var password = "Aa!" + Convert.ToHexString(RandomNumberGenerator.GetBytes(20));
        var user = new AppUser { UserName = email, Email = email, FullName = "Người kiểm thử" };
        var result = await scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>().CreateAsync(user, password);
        Assert.True(result.Succeeded);
        if (role is not null)
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.RoleGrants.Add(new() { UserId = user.Id, RoleCode = role, UnitId = scopeType == ScopeType.All ? null : unit, Scope = scopeType });
            await db.SaveChangesAsync();
        }
        return (user.Id, email, password);
    }

    public static string Verifier() => Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
    public static string AuthorizeUrl(string verifier, string redirect = "http://127.0.0.1:4200/callback", bool pkce = true) =>
        "/connect/authorize?client_id=uniassets-web&response_type=code&scope=openid%20profile%20offline_access%20uniassets_api&redirect_uri=" + Uri.EscapeDataString(redirect) +
        "&state=integration&nonce=" + Guid.NewGuid().ToString("N") + (pkce ? "&code_challenge_method=S256&code_challenge=" +
        Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))) : "");

    public async Task<string> LoginForCodeAsync(HttpClient client, string email, string password, string verifier)
    {
        var initial = await client.GetAsync(AuthorizeUrl(verifier));
        Assert.Equal(HttpStatusCode.Redirect, initial.StatusCode);
        var loginUrl = initial.Headers.Location!;
        var form = await client.GetStringAsync(loginUrl);
        string Input(string name)
        {
            var tag = Regex.Match(form, "<input[^>]*name=\"" + name + "\"[^>]*>").Value;
            return WebUtility.HtmlDecode(Regex.Match(tag, "value=\"([^\"]*)\"").Groups[1].Value);
        }
        var login = await client.PostAsync("/account/login", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["Email"] = email, ["Password"] = password, ["ReturnUrl"] = Input("ReturnUrl"),
            ["__RequestVerificationToken"] = Input("__RequestVerificationToken")
        }));
        Assert.Equal(HttpStatusCode.Redirect, login.StatusCode);
        var authorized = await client.GetAsync(login.Headers.Location);
        Assert.Equal(HttpStatusCode.Redirect, authorized.StatusCode);
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(authorized.Headers.Location!.Query);
        Assert.False(query.ContainsKey("error"));
        Assert.True(query.ContainsKey("code"), "Expected authorization callback; got path " + authorized.Headers.Location.AbsolutePath);
        return query["code"].ToString();
    }

    public static Task<HttpResponseMessage> ExchangeAsync(HttpClient client, string code, string verifier) =>
        client.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code", ["client_id"] = "uniassets-web", ["code"] = code,
            ["code_verifier"] = verifier, ["redirect_uri"] = "http://127.0.0.1:4200/callback"
        }));

    public async Task<JsonElement> LoginAsync(HttpClient client, string email, string password)
    {
        var verifier = Verifier();
        var code = await LoginForCodeAsync(client, email, password, verifier);
        using var response = await ExchangeAsync(client, code, verifier);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).Clone();
    }

    public static void Bearer(HttpClient client, string token) => client.DefaultRequestHeaders.Authorization = new("Bearer", token);
    public static Task<HttpResponseMessage> RefreshAsync(HttpClient client, string token) =>
        client.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        { ["grant_type"] = "refresh_token", ["client_id"] = "uniassets-web", ["refresh_token"] = token }));

    public async Task DisposeAsync()
    {
        if (Factory is not null) await Factory.DisposeAsync();
        if (Redis is not null) await Redis.DisposeAsync();
        foreach (var entry in previousRedis) Environment.SetEnvironmentVariable(entry.Key, entry.Value);
        Environment.SetEnvironmentVariable("ConnectionStrings__Main", previousConnection);
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", previousEnvironment);
        Environment.SetEnvironmentVariable("RateLimits__LoginPerMinute", previousRateLimit);
        NpgsqlConnection.ClearAllPools();
        if (!database.StartsWith("uniassets_test_", StringComparison.Ordinal) || database.Length != 47) throw new InvalidOperationException("Unsafe test database name.");
        if (string.IsNullOrEmpty(adminConnection)) return;
        await using var admin = new NpgsqlConnection(adminConnection);
        await admin.OpenAsync();
        await using var command = new NpgsqlCommand($"DROP DATABASE IF EXISTS {database} WITH (FORCE)", admin);
        await command.ExecuteNonQueryAsync();
    }
}
