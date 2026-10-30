using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace UniAssets.Api.Auth;

public sealed record SigningKeys(X509Certificate2 Signing, X509Certificate2 Encryption)
{
    public static SigningKeys Load(AuthSettings settings, IWebHostEnvironment environment)
    {
        X509Certificate2 Read(string? path, string? password, string name)
        {
            if (!string.IsNullOrEmpty(path)) return X509CertificateLoader.LoadPkcs12FromFile(path, password, X509KeyStorageFlags.EphemeralKeySet);
            if (!environment.IsDevelopment()) throw new InvalidOperationException($"Thiếu certificate {name} cho production.");
            var directory = Path.Combine(environment.ContentRootPath, ".local", "keys");
            Directory.CreateDirectory(directory);
            var file = Path.Combine(directory, name + ".pfx");
            if (!File.Exists(file))
            {
                using var rsa = RSA.Create(3072);
                var request = new CertificateRequest("CN=UniAssets development " + name, rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
                request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, true));
                using var cert = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-5), DateTimeOffset.UtcNow.AddYears(1));
                File.WriteAllBytes(file, cert.Export(X509ContentType.Pfx));
            }
            return X509CertificateLoader.LoadPkcs12FromFile(file, null, X509KeyStorageFlags.EphemeralKeySet);
        }
        return new(Read(settings.SigningCertificatePath, settings.SigningCertificatePassword, "signing"),
            Read(settings.EncryptionCertificatePath, settings.EncryptionCertificatePassword, "encryption"));
    }
}
