using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using UniAssets.Infrastructure.Persistence;

// Explicit connections from the caller; never print connection strings or row content.
var sourceString = Environment.GetEnvironmentVariable("UNIASSETS_TRANSFER_SOURCE") ?? throw new InvalidOperationException("Missing source.");
var targetString = Environment.GetEnvironmentVariable("UNIASSETS_TRANSFER_TARGET") ?? throw new InvalidOperationException("Missing target.");
var options = new DbContextOptionsBuilder<UniAssetsDbContext>();
DatabaseProvider.Configure(options, targetString, "SqlServer");
await using var context = new UniAssetsDbContext(options.Options);
var verifyOnly = args.Contains("--verify");
if (!verifyOnly) await context.Database.MigrateAsync();
await using var source = new NpgsqlConnection(sourceString);
await source.OpenAsync();
await using var sourceTx = await source.BeginTransactionAsync(IsolationLevel.RepeatableRead);
await using (var readOnly = new NpgsqlCommand("SET TRANSACTION READ ONLY", source, sourceTx)) await readOnly.ExecuteNonQueryAsync();
await using var target = new SqlConnection(targetString);
await target.OpenAsync();
await using var targetTx = (SqlTransaction)await target.BeginTransactionAsync(IsolationLevel.Serializable);
var tables = context.Model.GetEntityTypes().Select(x => x.GetTableName()!).Distinct().Where(x => x != "CacheGenerations").Order().ToArray();
if (!verifyOnly)
{
    // Refuse to overwrite even a partially populated destination.
    foreach (var table in tables)
    {
        await using var check = new SqlCommand($"SELECT COUNT_BIG(*) FROM [dbo].[{table}]", target, targetTx);
        if ((long)(await check.ExecuteScalarAsync())! != 0) throw new InvalidOperationException($"Destination is not empty: {table}");
        await using var disable = new SqlCommand($"ALTER TABLE [dbo].[{table}] NOCHECK CONSTRAINT ALL", target, targetTx);
        await disable.ExecuteNonQueryAsync();
    }
}
foreach (var table in tables)
{
    if (table == "PublishedAssetIntakes")
    {
        // This table was introduced after the archived PostgreSQL schema.
        await using var exists = new NpgsqlCommand("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_name=@table", source, sourceTx);
        exists.Parameters.AddWithValue("table", table);
        if ((long)(await exists.ExecuteScalarAsync())! == 0)
        {
            await using var empty = new SqlCommand($"SELECT COUNT_BIG(*) FROM [dbo].[{table}]", target, targetTx);
            if ((long)(await empty.ExecuteScalarAsync())! != 0) throw new InvalidOperationException("Destination has post-cutover intakes; cannot compare to archived source.");
            Console.WriteLine("Verified PublishedAssetIntakes: empty, added after source snapshot.");
            continue;
        }
    }
    await using var read = new NpgsqlCommand($"SELECT * FROM \"{table}\"", source, sourceTx);
    await using var reader = await read.ExecuteReaderAsync();
    var data = new DataTable(); data.Load(reader);
    if (!verifyOnly)
    {
        using var bulk = new SqlBulkCopy(target, SqlBulkCopyOptions.KeepIdentity | SqlBulkCopyOptions.KeepNulls, targetTx) { DestinationTableName = $"[dbo].[{table}]", BulkCopyTimeout = 120 };
        foreach (DataColumn column in data.Columns) bulk.ColumnMappings.Add(column.ColumnName, column.ColumnName);
        await bulk.WriteToServerAsync(data);
    }
    var columns = string.Join(",", data.Columns.Cast<DataColumn>().Select(c => $"[{c.ColumnName}]"));
    await using var verify = new SqlCommand($"SELECT {columns} FROM [dbo].[{table}]", target, targetTx);
    await using var verifiedReader = await verify.ExecuteReaderAsync();
    var verified = new DataTable(); verified.Load(verifiedReader);
    if (!Rows(data).SequenceEqual(Rows(verified))) throw new InvalidOperationException($"Data mismatch: {table}");
    Console.WriteLine($"Verified {table}: {data.Rows.Count} rows (all columns).");
}
if (!verifyOnly)
    foreach (var table in tables)
    {
        await using var enable = new SqlCommand($"ALTER TABLE [dbo].[{table}] WITH CHECK CHECK CONSTRAINT ALL", target, targetTx);
        await enable.ExecuteNonQueryAsync();
    }
await targetTx.CommitAsync(); await sourceTx.CommitAsync();
Console.WriteLine(verifyOnly ? "Verified SQL Server against PostgreSQL." : "Transfer committed and verified. Source unchanged.");

static string[] Rows(DataTable data) => data.Rows.Cast<DataRow>().Select(row =>
    Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(row.ItemArray.Select(value => value switch
    {
        null or DBNull => null,
        DateTime date => date.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture),
        DateTimeOffset date => date.UtcDateTime.ToString("O", CultureInfo.InvariantCulture),
        byte[] bytes => Convert.ToBase64String(bytes),
        IFormattable formatted => formatted.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString()
    }).ToArray())))).Order(StringComparer.Ordinal).ToArray();
