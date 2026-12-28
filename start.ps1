# First run installs what is needed, then starts the app and opens the browser.
Set-Location $PSScriptRoot
function Stop-WithMessage($msg) { Write-Host $msg -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

if (-not (Get-Command python -ErrorAction SilentlyContinue)) { Stop-WithMessage "Python is not installed. Get it from https://www.python.org/downloads/ and tick Add to PATH." }
$py = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
    Write-Host "Creating Python environment..." -ForegroundColor Cyan
    python -m venv --system-site-packages .venv
    if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Could not create the Python environment." }
}
$stamp = ".venv\requirements.installed"
$hash = (Get-FileHash requirements.txt).Hash
if (-not (Test-Path $stamp) -or (Get-Content $stamp) -ne $hash) {
    Write-Host "Installing Python packages..." -ForegroundColor Cyan
    & $py -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Package installation failed. Check your internet connection." }
    Set-Content $stamp $hash
}

if (-not (Test-Path "frontend\dist\index.html")) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Stop-WithMessage "Node.js is not installed. Get it from https://nodejs.org/" }
    Write-Host "Building the web app..." -ForegroundColor Cyan
    Push-Location frontend
    npm ci; if ($LASTEXITCODE -eq 0) { npm run build }
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { Stop-WithMessage "Web app build failed." }
}

$port = if ($env:APP_PORT) { $env:APP_PORT } elseif (Test-Path port.txt) { "$(Get-Content port.txt -TotalCount 1)".Trim() } else { 5001 }
$env:APP_PORT = $port
Write-Host "Starting My Learning Hub on http://127.0.0.1:$port (keep this window open)" -ForegroundColor Cyan
Start-Job { param($p) Start-Sleep -Seconds 4; Start-Process "http://127.0.0.1:$p" } -ArgumentList $port | Out-Null
& $py server\app.py
