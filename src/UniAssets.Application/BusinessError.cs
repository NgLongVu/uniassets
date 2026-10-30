namespace UniAssets.Application;

public sealed class BusinessError(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

public sealed record PageResult<T>(T[] Items, int Total, int Page, int PageSize);
