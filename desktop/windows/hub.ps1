# Starts, opens, checks, and stops the installed My Learning Hub app on Windows.
# Called by the Start Menu / Desktop shortcuts created by installer\install-windows.ps1.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File hub.ps1 -Action open|stop|status [-NoWindow]

param(
    [ValidateSet('open', 'stop', 'status')]
    [string]$Action = 'open',
    [switch]$NoWindow
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
$App = Join-Path $Root 'app'
$Library = Join-Path $Root 'library'
$StateFile = Join-Path $Root 'server.state'
$LogFile = Join-Path $Root 'server.log'
$ErrLogFile = Join-Path $Root 'server.err.log'
$PythonExe = Join-Path $Root 'venv\Scripts\python.exe'
$ServerScript = Join-Path $App 'server\app.py'

function Show-Failure {
    param([string]$Message)
    Write-Error $Message -ErrorAction Continue
    if (-not $NoWindow -and $env:HUB_NO_WINDOW -ne '1') {
        try {
            Add-Type -AssemblyName PresentationFramework -ErrorAction Stop
            [System.Windows.MessageBox]::Show($Message, 'My Learning Hub', 'OK', 'Error') | Out-Null
        } catch {
            # Ignore GUI failures in headless shells.
        }
    }
    exit 1
}

function Test-HubUp {
    param([int]$Port)
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2 -UseBasicParsing
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300)
    } catch {
        return $false
    }
}

function Test-PortFree {
    param([int]$Port)
    $listener = $null
    try {
        $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
        $listener.Server.ExclusiveAddressUse = $true
        $listener.Start()
        return $true
    } catch {
        return $false
    } finally {
        if ($null -ne $listener) {
            try { $listener.Stop() } catch {}
        }
    }
}

function Find-HubServer {
    if (-not (Test-Path $StateFile)) { return $null }
    try {
        $raw = (Get-Content -Path $StateFile -Raw -ErrorAction Stop).Trim()
        if ($raw -notmatch '^(\d+)\s+(\d+)$') { return $null }
        $pidNum = [int]$Matches[1]
        $portNum = [int]$Matches[2]
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $pidNum" -ErrorAction SilentlyContinue
        if ($null -ne $proc -and $proc.CommandLine -and $proc.CommandLine.ToLowerInvariant().Contains($ServerScript.ToLowerInvariant())) {
            return @{ Pid = $pidNum; Port = $portNum }
        }
    } catch {
        return $null
    }
    return $null
}

function Stop-HubServer {
    $info = Find-HubServer
    if ($null -ne $info) {
        try {
            & taskkill.exe /PID $info.Pid /T /F 2>$null | Out-Null
        } catch {
            Stop-Process -Id $info.Pid -Force -ErrorAction SilentlyContinue
        }
        for ($i = 0; $i -lt 30; $i++) {
            if (-not (Get-Process -Id $info.Pid -ErrorAction SilentlyContinue)) { break }
            Start-Sleep -Milliseconds 100
        }
    }
    Remove-Item -Path $StateFile -Force -ErrorAction SilentlyContinue
}

function Start-HubServer {
    if (-not (Test-Path $PythonExe) -or -not (Test-Path $ServerScript)) {
        Show-Failure 'Part of the app is missing. Run the Windows installer again. Your library is safe.'
    }

    $port = 0
    foreach ($candidate in 5001..5009) {
        if (Test-PortFree -Port $candidate) {
            $port = $candidate
            break
        }
    }
    if ($port -eq 0) {
        Show-Failure 'Ports 5001 to 5009 are all in use. Close another program and try again.'
    }

    New-Item -ItemType Directory -Path $Library -Force | Out-Null
    if (Test-Path $LogFile) { Clear-Content -Path $LogFile -ErrorAction SilentlyContinue }
    if (Test-Path $ErrLogFile) { Clear-Content -Path $ErrLogFile -ErrorAction SilentlyContinue }

    $env:LEARNING_HUB_DATA_DIR = $Library
    $env:APP_PORT = "$port"
    $env:PYTHONDONTWRITEBYTECODE = '1'

    $proc = Start-Process `
        -FilePath $PythonExe `
        -ArgumentList @("`"$ServerScript`"") `
        -WorkingDirectory $App `
        -WindowStyle Hidden `
        -RedirectStandardOutput $LogFile `
        -RedirectStandardError $ErrLogFile `
        -PassThru

    "$($proc.Id) $port" | Set-Content -Path $StateFile -Encoding Ascii -NoNewline

    for ($i = 0; $i -lt 120; $i++) {
        if (Test-HubUp -Port $port) {
            return $port
        }
        if ($proc.HasExited) { break }
        Start-Sleep -Milliseconds 250
    }

    try { & taskkill.exe /PID $proc.Id /T /F 2>$null | Out-Null } catch {}
    Remove-Item -Path $StateFile -Force -ErrorAction SilentlyContinue

    $tail = ''
    if (Test-Path $ErrLogFile) {
        $tail = (Get-Content -Path $ErrLogFile -Tail 12 -ErrorAction SilentlyContinue) -join "`n"
    }
    if (-not $tail -and (Test-Path $LogFile)) {
        $tail = (Get-Content -Path $LogFile -Tail 12 -ErrorAction SilentlyContinue) -join "`n"
    }
    if ($tail.Length -gt 400) { $tail = $tail.Substring($tail.Length - 400) }
    Show-Failure "The server did not start.`n`n$tail`n`nLogs: $ErrLogFile"
}

function Open-HubWindow {
    param([int]$Port)
    $url = "http://127.0.0.1:$Port"
    $candidates = @()
    foreach ($pair in @(
        @($env:ProgramFiles, 'Google\Chrome\Application\chrome.exe'),
        @(${env:ProgramFiles(x86)}, 'Google\Chrome\Application\chrome.exe'),
        @($env:LOCALAPPDATA, 'Google\Chrome\Application\chrome.exe'),
        @(${env:ProgramFiles(x86)}, 'Microsoft\Edge\Application\msedge.exe'),
        @($env:ProgramFiles, 'Microsoft\Edge\Application\msedge.exe'),
        @($env:ProgramFiles, 'BraveSoftware\Brave-Browser\Application\brave.exe'),
        @($env:LOCALAPPDATA, 'BraveSoftware\Brave-Browser\Application\brave.exe')
    )) {
        if ($pair[0]) { $candidates += (Join-Path $pair[0] $pair[1]) }
    }
    foreach ($browser in $candidates) {
        if ($browser -and (Test-Path $browser)) {
            Start-Process -FilePath $browser -ArgumentList @("--app=$url", '--window-size=1360,860') | Out-Null
            return
        }
    }
    Start-Process $url | Out-Null
}

switch ($Action) {
    'open' {
        $info = Find-HubServer
        if ($null -ne $info -and (Test-HubUp -Port $info.Port)) {
            $port = $info.Port
        } else {
            Stop-HubServer
            $port = Start-HubServer
        }
        if (-not $NoWindow -and $env:HUB_NO_WINDOW -ne '1') {
            Open-HubWindow -Port $port
        }
    }
    'stop' {
        Stop-HubServer
    }
    'status' {
        $info = Find-HubServer
        if ($null -ne $info -and (Test-HubUp -Port $info.Port)) {
            Write-Output "Running at http://127.0.0.1:$($info.Port)"
        } else {
            Write-Output 'Not running'
        }
    }
}
