using System.ComponentModel.DataAnnotations;

namespace UniAssets.Api.Auth;

public sealed class LoginInput
{
    [Required(ErrorMessage = "Vui lòng nhập email."), EmailAddress(ErrorMessage = "Email không hợp lệ."), StringLength(254)]
    public string Email { get; set; } = "";
    [Required(ErrorMessage = "Vui lòng nhập mật khẩu."), StringLength(1024)]
    public string Password { get; set; } = "";
    public string ReturnUrl { get; set; } = "/";
}
