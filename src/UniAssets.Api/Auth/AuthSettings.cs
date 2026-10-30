namespace UniAssets.Api.Auth;

public sealed class AuthSettings
{
    public string Issuer { get; set; } = "";
    public string WebOrigin { get; set; } = "";
    public string Audience { get; set; } = "uniassets-api";
    public string ClientId { get; set; } = "uniassets-web";
    public bool AllowDevelopmentHttp { get; set; }
    public string? SigningCertificatePath { get; set; }
    public string? SigningCertificatePassword { get; set; }
    public string? EncryptionCertificatePath { get; set; }
    public string? EncryptionCertificatePassword { get; set; }

    public void Validate(bool development)
    {
        if (!Uri.TryCreate(Issuer, UriKind.Absolute, out var issuer) ||
            !Uri.TryCreate(WebOrigin, UriKind.Absolute, out var origin) ||
            origin.AbsolutePath != "/" || !string.IsNullOrEmpty(origin.Query) || !string.IsNullOrEmpty(origin.Fragment) ||
            !string.IsNullOrEmpty(issuer.Query) || !string.IsNullOrEmpty(issuer.Fragment) ||
            !string.IsNullOrEmpty(issuer.UserInfo) || !string.IsNullOrEmpty(origin.UserInfo) ||
            string.IsNullOrWhiteSpace(ClientId) || string.IsNullOrWhiteSpace(Audience))
            throw new InvalidOperationException("Auth issuer/origin không hợp lệ.");
        if (AllowDevelopmentHttp && (!development || !issuer.IsLoopback || !origin.IsLoopback))
            throw new InvalidOperationException("HTTP chỉ được bật cho loopback trong Development.");
        if (!AllowDevelopmentHttp && (issuer.Scheme != "https" || origin.Scheme != "https"))
            throw new InvalidOperationException("Cấu hình xác thực yêu cầu HTTPS.");
        Issuer = issuer.AbsoluteUri;
        WebOrigin = origin.GetLeftPart(UriPartial.Authority);
    }
}
