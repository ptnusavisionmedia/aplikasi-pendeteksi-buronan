# Membangun APK Android yang menunjuk ke server ini, lalu memasangnya bila ada HP tersambung USB.
# Alamat server diambil dari PUBLIC_API_URL di apps/api/.env, jadi tidak perlu ditulis di repo.
#
#   powershell -ExecutionPolicy Bypass -File scripts\bangun-apk.ps1

$root = Split-Path -Parent $PSScriptRoot

$match = Select-String -Path (Join-Path $root 'apps\api\.env') -Pattern '^\s*PUBLIC_API_URL\s*=\s*"?([^"#\s]+)' |
    Select-Object -First 1
if (-not $match) { Write-Error 'PUBLIC_API_URL tidak ada di apps\api\.env'; exit 1 }
$apiUrl = $match.Matches[0].Groups[1].Value.TrimEnd('/')

if (-not (Get-Command flutter -ErrorAction SilentlyContinue)) {
    Write-Error 'Flutter belum terpasang atau belum ada di PATH. Lihat vault\07-Guides\Panduan Install Flutter.md'
    exit 1
}

Push-Location (Join-Path $root 'apps\mobile')
flutter build apk --release "--dart-define=API_BASE_URL=$apiUrl"
$built = $LASTEXITCODE
Pop-Location
if ($built -ne 0) { exit $built }

$apk = Join-Path $root 'apps\mobile\build\app\outputs\flutter-apk\app-release.apk'
Write-Host "APK: $apk"
Write-Host "Server: $apiUrl (komputer server harus menyala; tanpa Funnel, HP juga perlu Tailscale)"

if ((Get-Command adb -ErrorAction SilentlyContinue) -and (adb devices | Select-String "`tdevice$")) {
    adb install -r $apk
}
