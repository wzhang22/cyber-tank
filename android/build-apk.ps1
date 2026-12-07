# Builds the Android APK.
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build-apk.ps1 [-Variant debug|release] [-JavaHome <jdk17>]
# Needs a working JDK 17 (pass -JavaHome or set JAVA_HOME) and the Android SDK
# (ANDROID_HOME, or sdk.dir in android\local.properties). The page must be built first: node build.mjs
param(
  [ValidateSet('debug', 'release')][string]$Variant = 'debug',
  [string]$JavaHome
)
$ErrorActionPreference = 'Stop'
$android = $PSScriptRoot
Set-Location $android

if (-not $JavaHome) { $JavaHome = $env:JAVA_HOME }
if (-not $JavaHome -or -not (Test-Path (Join-Path $JavaHome 'bin\java.exe'))) {
  throw 'No JDK 17 found. Pass -JavaHome <path to a JDK 17> or set JAVA_HOME.'
}
# A partially extracted JDK still has bin\java.exe but no lib\jvm.cfg and fails with a confusing
# "could not open jvm.cfg", so check for it up front.
if (-not (Test-Path (Join-Path $JavaHome 'lib\jvm.cfg'))) {
  throw "JDK at $JavaHome is not usable (lib\jvm.cfg is missing). Point -JavaHome or JAVA_HOME at a complete JDK 17."
}
if (-not $env:ANDROID_HOME -and -not (Test-Path (Join-Path $android 'local.properties'))) {
  throw 'No Android SDK: set ANDROID_HOME or create android\local.properties with sdk.dir=...'
}

$env:JAVA_HOME = $JavaHome
$env:Path = "$JavaHome\bin;$env:Path"

$task = if ($Variant -eq 'release') { 'assembleRelease' } else { 'assembleDebug' }
# Gradle writes progress and warnings to stderr; PowerShell 5.1 turns that into terminating
# errors under $ErrorActionPreference = 'Stop', so relax it around the native call.
$ErrorActionPreference = 'Continue'
& "$android\gradlew.bat" ":app:$task" --console=plain
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -ne 0) { throw "gradle $task failed with exit code $code" }

$apk = Get-ChildItem -Recurse -Path (Join-Path $android 'app\build\outputs\apk') -Filter '*.apk' |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $apk) { throw 'no APK was produced' }
Write-Host ("APK: {0}  ({1:N1} MB)" -f $apk.FullName, ($apk.Length / 1MB))
