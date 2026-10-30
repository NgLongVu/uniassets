param([ValidateSet('migrate','init-admin')][string]$Action = 'migrate', [string]$Email, [string]$Name = 'Quản trị viên')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
if (-not $env:ConnectionStrings__Main) { . (Join-Path $PSScriptRoot 'load-local-config.ps1') }
if (-not $env:ASPNETCORE_ENVIRONMENT) { $env:ASPNETCORE_ENVIRONMENT = 'Development' }
try {
    if ($Action -eq 'init-admin') {
        if (-not $Email) { $Email = Read-Host 'Email quản trị viên' }
        $securePassword = Read-Host 'Mật khẩu mới (ít nhất 12 ký tự, có chữ hoa/thường, số và ký hiệu)' -AsSecureString
        $env:Bootstrap__Email = $Email
        $env:Bootstrap__Name = $Name
        $env:Bootstrap__Password = [System.Net.NetworkCredential]::new('', $securePassword).Password
    }
    dotnet run --project (Join-Path $PSScriptRoot '..\src\UniAssets.Api') --no-launch-profile --no-build -- ('--' + $Action)
    $taskExitCode = $LASTEXITCODE
} finally {
    Remove-Item Env:Bootstrap__Password,Env:Bootstrap__Email,Env:Bootstrap__Name -ErrorAction SilentlyContinue
}
exit $taskExitCode
