using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using StackExchange.Redis;

namespace UniAssets.IntegrationTests;

// Owns a separate Redis process, credentials and directory; never stops or flushes dev Redis.
public sealed class RedisTestServer : IAsyncDisposable
{
    private readonly string executable;
    private readonly string directory;
    private Process? process;
    public string Connection { get; }

    public RedisTestServer(string root)
    {
        executable = Environment.GetEnvironmentVariable("UNIASSETS_TEST_REDIS_SERVER")
            ?? Path.Combine(root, ".tools", "redis-8.2.10", "Redis-8.2.10-Windows-x64-msys2", "redis-server.exe");
        if (!File.Exists(executable)) throw new InvalidOperationException("Redis integration tests require a real server. Run tools/start-redis.ps1 or set UNIASSETS_TEST_REDIS_SERVER to redis-server.");
        directory = Path.Combine(root, ".local", "redis-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start(); var port = ((IPEndPoint)listener.LocalEndpoint).Port; listener.Stop();
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        Connection = $"127.0.0.1:{port},password={password},connectTimeout=300,asyncTimeout=300,connectRetry=0";
        File.WriteAllText(Path.Combine(directory, "redis.conf"), $"""
            bind 127.0.0.1
            protected-mode yes
            port {port}
            requirepass {password}
            save ""
            appendonly no
            maxmemory 32mb
            maxmemory-policy allkeys-lru
            daemonize no
            logfile "redis.log"
            """);
    }

    public async Task Start()
    {
        if (process is { HasExited: false }) return;
        var start = new ProcessStartInfo(executable) { WorkingDirectory = directory, UseShellExecute = false, CreateNoWindow = true };
        start.ArgumentList.Add("redis.conf");
        process = Process.Start(start) ?? throw new InvalidOperationException("Could not start isolated Redis.");
        var until = DateTime.UtcNow.AddSeconds(10);
        while (DateTime.UtcNow < until && !process.HasExited)
        {
            try { await using var client = await ConnectionMultiplexer.ConnectAsync(Connection); await client.GetDatabase().PingAsync(); return; }
            catch (RedisConnectionException) { await Task.Delay(100); }
        }
        throw new InvalidOperationException("Isolated Redis did not become ready. Check .local/redis-tests.");
    }

    public async Task Stop()
    {
        if (process is { HasExited: false }) { process.Kill(entireProcessTree: true); await process.WaitForExitAsync(); }
        process?.Dispose(); process = null;
    }

    public async ValueTask DisposeAsync() => await Stop();
}
