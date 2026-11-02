using System.ComponentModel.DataAnnotations;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Application.Operations;

public sealed record CashflowInput(Guid RequestId, DateOnly OccurredOn, [Required] string Direction,
    [Required] string Category, [Required] string UnitId, Guid? RoomId,
    [Range(typeof(decimal), "0.01", "9999999999999999.99")] decimal Amount,
    [Required, MaxLength(80)] string DocumentNumber, [Required, StringLength(2000, MinimumLength = 3)] string Description,
    [MaxLength(150)] string Counterparty = "", [MaxLength(200)] string Reference = "");
public sealed record CashflowCancellation(Guid Version, [Required, StringLength(2000, MinimumLength = 5)] string Reason);
public sealed record CashflowFilter(string Period = "month", int? Year = null, int? Month = null,
    DateOnly? From = null, DateOnly? To = null, string? UnitId = null, Guid? RoomId = null,
    string? Direction = null, bool IncludeDescendants = true);
public sealed record CashflowRow(Guid Id, Guid Version, DateOnly OccurredOn, string Direction, string Category,
    decimal Amount, string DocumentNumber, string Description, string Counterparty, string Reference,
    string UnitId, string UnitName, Guid? RoomId, string? RoomName);
public sealed record CashflowCategoryTotal(string Direction, string Category, decimal Amount, int Count);
public sealed record CashflowReport(DateOnly From, DateOnly To, decimal Income, decimal Expense, decimal Net,
    CashflowCategoryTotal[] Categories, PageResult<CashflowRow> Entries);
public interface ICashflowOperations
{
    Task<CashflowReport> Report(CurrentAccess actor, CashflowFilter filter, int page, int size, CancellationToken ct);
    Task<byte[]> Export(CurrentAccess actor, CashflowFilter filter, CancellationToken ct);
    Task<CashflowEntry> Record(CurrentAccess actor, CashflowInput input, CancellationToken ct);
    Task<CashflowEntry> Cancel(CurrentAccess actor, Guid id, CashflowCancellation input, CancellationToken ct);
}
