using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Xml.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application.Operations;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task CashflowExportRequiresTheEntireVisibleResultToBeExportable()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2024, 7, 1), 100));
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(other.Unit, new(2024, 7, 1), 200));
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var service = scope.ServiceProvider.GetRequiredService<ICashflowOperations>();
        var actor = new CurrentAccess("reader", "Người xem", "reader@example.invalid", Guid.NewGuid(), [],
            [new("reports.read", false, [own.Unit.Id, other.Unit.Id]), new("reports.export", false, [own.Unit.Id])]);
        var filter = new CashflowFilter("year", 2024);
        var report = await service.Report(actor, filter, 1, 20, default);
        Assert.Equal(300, report.Expense);
        var error = await Assert.ThrowsAsync<BusinessError>(() => service.Export(actor, filter, default));
        Assert.Equal(403, error.Status);
        Assert.NotEmpty(await service.Export(actor, filter with { UnitId = own.Unit.Id }, default));
        var exportOnly = actor with { Permissions = [new("reports.export", true, [])] };
        Assert.Equal(403, (await Assert.ThrowsAsync<BusinessError>(() => service.Export(exportOnly, filter, default))).Status);
    }

    private static CashflowInput Money(Unit unit, DateOnly date, decimal amount, string direction = "expense", Guid? room = null) =>
        new(Guid.NewGuid(), date, direction, direction == "income" ? "disposal" : "repair", unit.Id, room, amount,
            "TC-" + Guid.NewGuid().ToString("N"), "Thanh toán thiết bị kiểm thử", "Đối tác kiểm thử", "TS-KIEMTHU");

    [Fact]
    public async Task CashflowMonthYearAndDateRangeHaveInclusiveBoundariesAndSeparateIncomeExpense()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2024, 2, 1), 100.25m));
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2024, 2, 29), 200.50m, "income", own.Room.Id));
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2024, 3, 1), 300));
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2023, 12, 31), 400));
        var prefix = "/api/v1/reports/cashflow?unitId=" + own.Unit.Id;
        var month = (await admin.GetFromJsonAsync<CashflowReport>(prefix + "&period=month&year=2024&month=2"))!;
        Assert.Equal(new DateOnly(2024, 2, 29), month.To); Assert.Equal(200.50m, month.Income); Assert.Equal(100.25m, month.Expense); Assert.Equal(100.25m, month.Net); Assert.Equal(2, month.Entries.Total);
        var year = (await admin.GetFromJsonAsync<CashflowReport>(prefix + "&period=year&year=2024"))!;
        Assert.Equal(3, year.Entries.Total); Assert.Equal(400.25m, year.Expense);
        var range = (await admin.GetFromJsonAsync<CashflowReport>(prefix + "&period=range&from=2024-02-29&to=2024-03-01"))!;
        Assert.Equal(2, range.Entries.Total); Assert.Equal(200.50m, range.Income); Assert.Equal(300m, range.Expense);
        var room = (await admin.GetFromJsonAsync<CashflowReport>(prefix + "&period=year&year=2024&roomId=" + own.Room.Id))!;
        Assert.Single(room.Entries.Items); Assert.Equal(own.Room.Id, room.Entries.Items[0].RoomId);
        var empty = (await admin.GetFromJsonAsync<CashflowReport>(prefix + "&period=year&year=2022"))!;
        Assert.Empty(empty.Entries.Items); Assert.Equal(0, empty.Net);
    }

    [Theory]
    [InlineData("period=month&month=13")]
    [InlineData("period=year&year=2201")]
    [InlineData("period=range&from=2024-03-01&to=2024-02-01")]
    [InlineData("period=range&from=2024-02-01")]
    [InlineData("period=bad")]
    [InlineData("direction=unknown")]
    public async Task CashflowRejectsInvalidFilters(string query)
    {
        using var admin = await LoginAs();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync("/api/v1/reports/cashflow?" + query)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync("/api/v1/reports/cashflow/export?" + query)).StatusCode);
    }

    [Fact]
    public async Task CashflowIdempotencyCancellationAndConcurrentRecordsNeverDoubleCount()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var input = Money(own.Unit, new(2024, 5, 1), 1500);
        var attempts = await Task.WhenAll(admin.PostAsJsonAsync("/api/v1/reports/cashflow", input), admin.PostAsJsonAsync("/api/v1/reports/cashflow", input));
        Assert.All(attempts, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
        var saved = (await attempts[0].Content.ReadFromJsonAsync<CashflowEntry>())!;
        Assert.Equal(saved.Id, (await attempts[1].Content.ReadFromJsonAsync<CashflowEntry>())!.Id);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/reports/cashflow", input with { Amount = 1700 })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/reports/cashflow", input with { RequestId = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/reports/cashflow/{saved.Id}/cancel", new CashflowCancellation(Guid.NewGuid(), "Ghi nhận bị trùng"))).StatusCode);
        var cancellation = new CashflowCancellation(saved.Version, "Ghi nhận bị trùng cần thay thế");
        var cancellations = await Task.WhenAll(admin.PostAsJsonAsync($"/api/v1/reports/cashflow/{saved.Id}/cancel", cancellation), admin.PostAsJsonAsync($"/api/v1/reports/cashflow/{saved.Id}/cancel", cancellation));
        Assert.Single(cancellations, x => x.StatusCode == HttpStatusCode.OK); Assert.Single(cancellations, x => x.StatusCode == HttpStatusCode.Conflict);
        var report = (await admin.GetFromJsonAsync<CashflowReport>($"/api/v1/reports/cashflow?period=year&year=2024&unitId={own.Unit.Id}"))!;
        Assert.Equal(0, report.Expense); Assert.Empty(report.Entries.Items);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/reports/cashflow", input)).StatusCode);
        await using var scope = fixture.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        Assert.Equal(1, await db.CashflowEntries.CountAsync(x => x.Id == saved.Id && x.Cancelled));
        Assert.Equal(2, await db.AuditEntries.CountAsync(x => x.EntityType == "CashflowEntry" && x.EntityId == saved.Id.ToString()));
    }

    [Fact]
    public async Task CashflowChecksReadWriteScopeAndDoesNotCountUnpaidAssetOrRepairValues()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var outside = await SetupAssets(admin);
        var child = await Created<Unit>(admin, "units", new UnitInput("CF" + Guid.NewGuid().ToString("N"), "Trung tâm thu chi", "center", own.Unit.Id, Guid.Empty));
        await Created<CashflowEntry>(admin, "reports/cashflow", Money(child, new(2024, 5, 1), 250));
        var foreign = await Created<CashflowEntry>(admin, "reports/cashflow", Money(outside.Unit, new(2024, 5, 1), 500));
        using var faculty = await LoginUser(await fixture.CreateUserAsync("faculty", own.Unit.Id, ScopeType.Subtree));
        var query = "/api/v1/reports/cashflow?period=year&year=2024&unitId=";
        Assert.Equal(250, (await faculty.GetFromJsonAsync<CashflowReport>(query + own.Unit.Id))!.Expense);
        Assert.Equal(250, (await faculty.GetFromJsonAsync<CashflowReport>(query + "TRUONG"))!.Expense);
        Assert.Empty((await faculty.GetFromJsonAsync<CashflowReport>(query + outside.Unit.Id))!.Entries.Items);
        Assert.Equal(HttpStatusCode.Forbidden, (await faculty.PostAsJsonAsync("/api/v1/reports/cashflow", Money(own.Unit, new(2024, 5, 1), 1))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await faculty.PostAsJsonAsync($"/api/v1/reports/cashflow/{foreign.Id}/cancel", new CashflowCancellation(foreign.Version, "Không đúng phạm vi"))).StatusCode);
        // A custom scoped finance role must not write to another unit or reveal its entries.
        var role = "finance_" + Guid.NewGuid().ToString("N");
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.Roles.Add(new() { Code = role, Name = "Thu chi kiểm thử", Permissions = new[] { "reports.read", "reports.export", "finance.record", "finance.cancel" }.Select(p => new RolePermission { RoleCode = role, Permission = p }).ToList() });
            await db.SaveChangesAsync();
        }
        using var scoped = await LoginUser(await fixture.CreateUserAsync(role, own.Unit.Id, ScopeType.Self));
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PostAsJsonAsync("/api/v1/reports/cashflow", Money(outside.Unit, new(2024, 5, 1), 1))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PostAsJsonAsync($"/api/v1/reports/cashflow/{foreign.Id}/cancel", new CashflowCancellation(foreign.Version, "Sai đơn vị ghi nhận"))).StatusCode);
        var ownReport = (await scoped.GetFromJsonAsync<CashflowReport>(query + own.Unit.Id))!;
        Assert.Equal(0, ownReport.Expense); // SetupAssets has a price, but that is not a cash payment.
        await Created<CashflowEntry>(scoped, "reports/cashflow", Money(own.Unit, new(2024, 5, 1), 100));
    }

    [Fact]
    public async Task CashflowInvalidInputsDoNotWriteAndWorkbookMatchesAllPages()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        var valid = Money(own.Unit, new(2024, 6, 1), 100);
        foreach (var invalid in new[] { valid with { Amount = 0 }, valid with { Amount = 1.001m }, valid with { Category = "disposal" }, valid with { OccurredOn = new(2200, 1, 1) }, valid with { RoomId = other.Room.Id } })
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync("/api/v1/reports/cashflow", invalid)).StatusCode);
        await Created<CashflowEntry>(admin, "reports/cashflow", valid with { Description = "=HYPERLINK(kiểm thử)" });
        for (var i = 0; i < 12; i++) await Created<CashflowEntry>(admin, "reports/cashflow", Money(own.Unit, new(2024, 6, 2), 10, "income"));
        var filter = "period=month&year=2024&month=6&unitId=" + own.Unit.Id;
        var report = (await admin.GetFromJsonAsync<CashflowReport>("/api/v1/reports/cashflow?" + filter + "&page=2&pageSize=10"))!;
        Assert.Equal(13, report.Entries.Total); Assert.Equal(3, report.Entries.Items.Length); Assert.Equal(120, report.Income); Assert.Equal(100, report.Expense);
        var response = await admin.GetAsync("/api/v1/reports/cashflow/export?" + filter);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var zip = new ZipArchive(new MemoryStream(await response.Content.ReadAsByteArrayAsync()));
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        using var details = zip.GetEntry("xl/worksheets/sheet2.xml")!.Open(); var xml = XDocument.Load(details);
        Assert.Equal(14, xml.Descendants(ns + "row").Count()); Assert.Empty(xml.Descendants(ns + "f"));
        using var summary = zip.GetEntry("xl/worksheets/sheet1.xml")!.Open(); var totals = XDocument.Load(summary);
        var numbers = totals.Descendants(ns + "v").Select(x => decimal.Parse(x.Value, System.Globalization.CultureInfo.InvariantCulture)).ToArray();
        Assert.Contains(120m, numbers); Assert.Contains(100m, numbers);
    }
}
