@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0.tools\node-v24.22.2-win-x64\node.exe" (
    "%~dp0.tools\node-v24.22.2-win-x64\node.exe" "%~dp0tools\start-development.cjs"
) else (
    node "%~dp0tools\start-development.cjs"
)
if errorlevel 1 (
    echo Khong khoi dong duoc UniAssets. Xem thong bao loi phia tren.
    pause
    exit /b 1
)
