# Runs the live site's backend on this PC (XAMPP MySQL + FastAPI) and opens the ngrok tunnel that
# smile-bangaram.vercel.app forwards /api to. Keep this window open while the site should be live.
#
#   .\start-live.ps1                      (uses NGROK_DOMAIN from backend\.env, or your ngrok dev domain)
#   .\start-live.ps1 -Domain xyz.ngrok-free.app
param([string]$Domain = "")

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$backend = Join-Path $root "backend"

if (-not $Domain) {
    $line = Get-Content (Join-Path $backend ".env") -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\s*NGROK_DOMAIN\s*=' } | Select-Object -First 1
    if ($line) { $Domain = ($line -split '=', 2)[1].Trim() }
}

# 1) XAMPP MySQL
$mysql = Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue
if (-not $mysql) {
    Write-Host "MySQL isn't running. Open the XAMPP Control Panel and click Start next to MySQL, then run this again." -ForegroundColor Red
    exit 1
}
Write-Host "MySQL (XAMPP) is running." -ForegroundColor Green

# 2) Backend on port 8000
function Test-Backend { try { (Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 5).db -eq "ok" } catch { $false } }
if (-not (Test-Backend)) {
    Write-Host "Starting the backend…"
    Start-Process -FilePath (Join-Path $backend ".venv\Scripts\python.exe") -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $backend -WindowStyle Minimized
    for ($i = 0; $i -lt 30 -and -not (Test-Backend); $i++) { Start-Sleep -Seconds 1 }
}
if (-not (Test-Backend)) {
    Write-Host "The backend didn't start or can't reach MySQL. Check backend\.env (DATABASE_URL) and try again." -ForegroundColor Red
    exit 1
}
Write-Host "Backend is running and connected to MySQL." -ForegroundColor Green

# 3) Tunnel
Write-Host ""
if ($Domain) {
    Write-Host "Opening the tunnel at https://$Domain  (Ctrl+C to stop; the live site's data goes offline when you do)" -ForegroundColor Cyan
    ngrok http --url="https://$Domain" 8000
} else {
    Write-Host "Opening the tunnel. Copy the https://….ngrok-free.app address it shows (Forwarding line)," -ForegroundColor Cyan
    Write-Host "then add NGROK_DOMAIN=<that address without https://> to backend\.env so it's used every time." -ForegroundColor Cyan
    ngrok http 8000
}
