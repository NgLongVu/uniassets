@echo off
setlocal
cd /d "%~dp0"
where pwsh.exe >nul 2>nul
if errorlevel 1 (
    echo Can cai PowerShell 7 de chay UniAssets.
    pause
    exit /b 1
)
pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\start-development.ps1"
if errorlevel 1 (
    echo Khong khoi dong duoc UniAssets. Xem thong bao loi phia tren.
    pause
    exit /b 1
)
