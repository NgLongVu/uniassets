using SkiaSharp;
using UniAssets.Application;

namespace UniAssets.Infrastructure.Operations;
internal static class InventoryImageValidator
{
    private static readonly SemaphoreSlim DecodeSlots = new(2);
    private const string Error = "Ảnh phải là PNG/JPEG hợp lệ, tối đa 5 MB, 8192 pixel mỗi chiều và 16 triệu pixel.";
    public static async Task Validate(byte[] data, string contentType, CancellationToken ct)
    {
        if (data.Length is 0 or > 5 * 1024 * 1024 || contentType is not ("image/png" or "image/jpeg"))
            throw new BusinessError(400, Error);
        await DecodeSlots.WaitAsync(ct);
        try
        {
            using var encoded = SKData.CreateCopy(data);
            using var codec = SKCodec.Create(encoded);
            if (codec is null || codec.EncodedFormat != (contentType == "image/png" ? SKEncodedImageFormat.Png : SKEncodedImageFormat.Jpeg))
                throw new BusinessError(400, Error);
            var info = codec.Info;
            // Check dimensions before allocating pixels; incomplete decodes are failures too.
            if (info.Width is <= 0 or > 8192 || info.Height is <= 0 or > 8192 || (long)info.Width * info.Height > 16_000_000 || codec.FrameCount > 1)
                throw new BusinessError(400, Error);
            using var pixels = new SKBitmap(new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
            if (pixels.GetPixels() == IntPtr.Zero || codec.GetPixels(pixels.Info, pixels.GetPixels()) != SKCodecResult.Success)
                throw new BusinessError(400, Error);
        }
        finally
        {
            DecodeSlots.Release();
        }
    }
}
