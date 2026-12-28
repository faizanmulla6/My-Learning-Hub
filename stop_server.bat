@echo off
title Stop My Learning Hub Server
echo Stopping My Learning Hub server on port 5001...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$procs = Get-NetTCPConnection -LocalPort 5001 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; " ^
  "if ($procs) { foreach ($p in $procs) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue; Write-Host ('Stopped PID ' + $p) -ForegroundColor Green } } " ^
  "else { Write-Host 'No server is currently running on port 5001.' -ForegroundColor Yellow }"
if "%1"=="--silent" exit /b 0
timeout /t 2 >nul
