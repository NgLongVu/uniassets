using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using UniAssets.Application;

namespace UniAssets.Api.Support;

public sealed class ApiExceptionHandler(IProblemDetailsService problems, ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        if (exception is OperationCanceledException && ct.IsCancellationRequested) return false;
        var cause = exception is DbUpdateException and not DbUpdateConcurrencyException ? exception.InnerException ?? exception : exception;
        var status = cause switch
        {
            BusinessError error => error.Status,
            DbUpdateConcurrencyException => 409,
            PostgresException { SqlState: "23001" or "23505" or "23503" or "23514" or "40001" or "40P01" } => 409,
            PostgresException { SqlState: "22001" or "22003" or "23502" } => 400,
            PostgresException => 500,
            NpgsqlException => 503,
            _ => 500
        };
        logger.LogError("Request failed: {ExceptionType}, HTTP {Status}", cause?.GetType().Name, status);
        context.Response.StatusCode = status;
        return await problems.TryWriteAsync(new()
        {
            HttpContext = context,
            ProblemDetails = new ProblemDetails
            {
                Status = status,
                Title = cause is BusinessError business ? business.Message : status switch { 409 => "Dữ liệu xung đột. Hãy tải lại và kiểm tra.", 503 => "Không thể kết nối cơ sở dữ liệu.", _ => "Không thể xử lý yêu cầu." },
                Extensions = { ["traceId"] = context.TraceIdentifier }
            }
        });
    }
}
