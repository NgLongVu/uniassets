using Microsoft.AspNetCore.Identity;

namespace UniAssets.Infrastructure.Identity;

public sealed class AppUser : IdentityUser
{
    public string FullName { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
