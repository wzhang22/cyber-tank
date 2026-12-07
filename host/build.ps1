# Builds the native window shell (dist\CyberTank.exe) with the C# compiler that ships
# with Windows. No SDK or install needed: .NET Framework 4.x + the WebView2 assemblies
# vendored in host\vendor (from the Microsoft.Web.WebView2 NuGet package).
#   powershell -NoProfile -ExecutionPolicy Bypass -File host\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $PSCommandPath
$root = Split-Path -Parent $here
$dist = Join-Path $root 'dist'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw '找不到 C# 编译器（.NET Framework 4.x），无法编译窗口外壳。' }

New-Item -ItemType Directory -Force -Path $dist | Out-Null
$refs = @(
    (Join-Path $here 'vendor\Microsoft.Web.WebView2.Core.dll'),
    (Join-Path $here 'vendor\Microsoft.Web.WebView2.WinForms.dll'),
    'System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Web.Extensions.dll'
)
$cscArgs = @('/nologo', '/codepage:65001', '/target:winexe', '/platform:x64', '/optimize+', "/out:$dist\CyberTank.exe")
foreach ($r in $refs) { $cscArgs += "/r:$r" }
$cscArgs += (Join-Path $here 'Program.cs')

$ErrorActionPreference = 'Continue'
$out = & $csc @cscArgs 2>&1
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -ne 0) {
    $out | ForEach-Object { Write-Host $_.ToString() }      # show the compiler's own diagnostics
    throw "编译失败（csc 退出码 $code）"
}

foreach ($f in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
    Copy-Item (Join-Path $here "vendor\$f") $dist -Force
}
Write-Host "built dist\CyberTank.exe"
