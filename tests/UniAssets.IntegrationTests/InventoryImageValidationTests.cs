using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SkiaSharp;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    private static byte[] EncodedPhoto(SKEncodedImageFormat format, int width = 16, int height = 16)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(SKColors.SteelBlue);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, 90);
        return data.ToArray();
    }

    private static MultipartFormDataContent ImageUpload(Guid version, byte[] bytes, string mime)
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent(version.ToString()), "version");
        var file = new ByteArrayContent(bytes); file.Headers.ContentType = new(mime);
        form.Add(file, "file", "anh"); return form;
    }

    [Fact]
    public async Task InventoryRejectsFakeTruncatedAndOversizedDecodedImagesAtomically()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); await Place(admin, own.Asset, own.Room);
        var inv = await Created<Inventory>(admin, "inventories", new InventoryInput("Xác thực ảnh", own.Room.Id, own.Unit.Id, Guid.Empty));
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        var item = Assert.Single(detail.Items);
        var png = EncodedPhoto(SKEncodedImageFormat.Png); var jpeg = EncodedPhoto(SKEncodedImageFormat.Jpeg);
        var invalid = new (byte[] Bytes, string Mime)[] {
            ([137,80,78,71,13,10,26,10], "image/png"), ([255,216,255,224], "image/jpeg"),
            (png[..(png.Length / 2)], "image/png"), (jpeg[..(jpeg.Length / 2)], "image/jpeg"),
            (png, "image/jpeg"), (jpeg, "image/png"),
            (EncodedPhoto(SKEncodedImageFormat.Png, 8193, 1), "image/png"),
            (EncodedPhoto(SKEncodedImageFormat.Png, 4001, 4000), "image/png")
        };
        foreach (var (bytes, mime) in invalid)
        {
            using var form = ImageUpload(inv.Version, bytes, mime);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", form)).StatusCode);
        }
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        Assert.Equal(inv.Version, detail.Header.Version); Assert.Empty(Assert.Single(detail.Items).Attachments);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            Assert.False(await db.AuditEntries.AnyAsync(x => x.EntityId == inv.Id.ToString() && x.Action == "attach"));
        }
        foreach (var (bytes, mime) in new[] { (png, "image/png"), (jpeg, "image/jpeg") })
        {
            using var form = ImageUpload(detail.Header.Version, bytes, mime);
            Assert.Equal(HttpStatusCode.Created, (await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", form)).StatusCode);
            detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        }
        Assert.Equal(2, Assert.Single(detail.Items).Attachments.Length);
    }
}
