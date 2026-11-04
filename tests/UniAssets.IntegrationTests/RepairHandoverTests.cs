using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using UniAssets.Domain.Operations;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    private static async Task<HttpResponseMessage> SendRepairDocument(HttpClient client, RepairTicket ticket, string stage)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent("%PDF-1.7\n%%EOF\n"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(file, "file", "signed.pdf");
        form.Add(new StringContent(ticket.Version.ToString()), "version");
        return await client.PostAsync($"/api/v1/tickets/{ticket.Id}/handover/{stage}", form);
    }

    private static async Task<RepairTicket> RecordRepairDocument(HttpClient client, RepairTicket ticket, string stage)
    {
        using var response = await SendRepairDocument(client, ticket, stage);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RepairTicket>())!;
    }
}
