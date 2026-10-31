using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Microsoft.Data.SqlClient;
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
            SqlException { Number: 2601 or 2627 or 547 or 1205 or 3960 or 51001 } => 409,
            SqlException { Number: 8152 or 2628 or 8115 or 515 } => 400,
            SqlException { Number: -2 or 2 or 53 or 233 or 4060 or 18456 } => 503,
            SqlException => 500,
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
