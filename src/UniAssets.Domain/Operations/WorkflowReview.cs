namespace UniAssets.Domain.Operations;

public interface IReviewedOperation
{
    string UnitId { get; set; }
    WorkflowReview Review { get; set; }
}

public sealed class WorkflowReview
{
    public string Stage { get; set; } = "faculty_pending";
    public string? FacultyUnitId { get; set; }
    public string? FacultyBy { get; set; }
    public string? FacultyName { get; set; }
    public DateTimeOffset? FacultyAt { get; set; }
    public string? SchoolBy { get; set; }
    public string? SchoolName { get; set; }
    public DateTimeOffset? SchoolAt { get; set; }
    public string? ReturnReason { get; set; }
    public string? ReturnedBy { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
}
