# Menyalakan layanan di komputer ini agar perangkat lain bisa memakai aplikasi lewat Tailscale:
# video (MediaMTX), mesin deteksi, lalu API. Aman dijalankan berulang: yang sudah hidup dilewati.
#
#   powershell -ExecutionPolicy Bypass -File scripts\nyalakan-server.ps1

$root = Split-Path -Parent $PSScriptRoot

function Test-Listening([int]$Port) {
    [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Wait-Listening([int]$Port, [int]$Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while (-not (Test-Listening $Port) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }
    Test-Listening $Port
}

function Test-Docker {
    docker info *> $null
    $LASTEXITCODE -eq 0
}

function Start-Window([string]$Title, [string]$Directory, [string]$Command) {
    Start-Process powershell.exe -WorkingDirectory $Directory -ArgumentList '-NoProfile', '-NoExit', '-Command', "`$Host.UI.RawUI.WindowTitle = '$Title'; $Command"
}

# 1. Video. Di mode cloud hanya MediaMTX yang dibutuhkan; di mode lokal semua container.
if (-not (Test-Docker)) {
    Write-Host 'Menyalakan Docker Desktop (bisa sampai beberapa menit)...'
    Start-Process (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
    $deadline = (Get-Date).AddMinutes(3)
    while (-not (Test-Docker) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 5 }
}
$services = @()
if (Select-String -Path (Join-Path $root 'apps\api\.env') -Pattern '^\s*STORAGE_DRIVER\s*=\s*"?supabase' -Quiet) {
    $services = @('mediamtx')
}
docker compose -f (Join-Path $root 'infra\docker-compose.yml') up -d @services
$videoOk = $LASTEXITCODE -eq 0

# 2. Mesin deteksi harus hidup sebelum API: API hanya sekali mengaktifkan kamera, saat ia menyala.
$engineStarted = $false
if (-not (Test-Listening 8000)) {
    Write-Host 'Menyalakan mesin deteksi (memuat model, tunggu sebentar)...'
    Start-Window 'Sigap - mesin deteksi' (Join-Path $root 'services\detection-engine') '.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000'
    $engineStarted = $true
}
$engineOk = Wait-Listening 8000 180

# 3. API
if (-not (Test-Listening 4001)) {
    Write-Host 'Menyalakan API...'
    Start-Window 'Sigap - API' $root 'pnpm.cmd --filter api dev'
} elseif ($engineStarted) {
    # API memeriksa mesin deteksi tiap ~15 detik dan memasang ulang kamera yang belum dipantau.
    Write-Host 'API sudah hidup; kamera dipasang ke mesin deteksi otomatis dalam ~15 detik.'
}
$apiOk = Wait-Listening 4001 90

# 4. Alamat Tailscale (tersimpan, jadi biasanya sudah ada). API dan video HLS terbuka ke internet
#    lewat Funnel; WHEP hanya untuk perangkat ber-Tailscale karena medianya tidak lewat Funnel.
$serve = tailscale serve status | Out-String
$routes = @(
    @{ Mode = 'funnel'; Https = 443; Local = 4001 },
    @{ Mode = 'funnel'; Https = 8443; Local = 8888 },
    @{ Mode = 'serve'; Https = 10000; Local = 8889 }
)
foreach ($route in $routes) {
    if ($serve -notmatch "127\.0\.0\.1:$($route.Local)\b") {
        Write-Warning "Alamat Tailscale belum diatur. Jalankan: tailscale $($route.Mode) --bg --https=$($route.Https) http://127.0.0.1:$($route.Local)"
    }
}
$name = (tailscale status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.')
$remoteOk = $false
try {
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "https://$name/health" | Out-Null
    $remoteOk = $true
} catch {
    Write-Warning "API tidak terjangkau lewat Tailscale: $($_.Exception.Message)"
}

function Format-State([bool]$Ok) { if ($Ok) { 'OK' } else { 'GAGAL' } }

Write-Host ''
Write-Host "Video (MediaMTX)        : $(Format-State $videoOk)"
Write-Host "Mesin deteksi           : $(Format-State $engineOk)"
Write-Host "API                     : $(Format-State $apiOk)"
Write-Host "API lewat Tailscale     : $(Format-State $remoteOk)"
Write-Host ''
Write-Host 'Di perangkat lain: buka https://aplikasi-pendeteksi-buronan.vercel.app'
