@echo off
rem Cyber Tank: double-click to open the desktop tank window.
rem If it has not been built yet, this builds it first (needs Node.js and the .NET Framework that ships with Windows).
setlocal
cd /d "%~dp0"
if not exist "dist\CyberTank.exe" goto :build
if not exist "dist\cyber-tank.html" goto :build
start "" "%~dp0dist\CyberTank.exe"
exit /b 0

:build
echo First run: building Cyber Tank...
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is required for the first build. Please install it and run again.
    pause
    exit /b 1
)
call npm.cmd install --no-audit --no-fund
if errorlevel 1 ( echo npm install failed. & pause & exit /b 1 )
node build.mjs
if errorlevel 1 ( echo Bundling the page failed. & pause & exit /b 1 )
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0host\build.ps1"
if errorlevel 1 ( echo Building the window shell failed. & pause & exit /b 1 )
start "" "%~dp0dist\CyberTank.exe"
exit /b 0
