# Installs, updates, or removes My Learning Hub on Windows (PowerShell 5.1+ / 7+).
#   One-liner:        irm https://raw.githubusercontent.com/faizanmulla6/My-Learning-Hub/main/installer/install-windows.ps1 | iex
#   Remove:           & ([scriptblock]::Create((irm https://raw.githubusercontent.com/faizanmulla6/My-Learning-Hub/main/installer/install-windows.ps1))) -Uninstall
#   From a checkout:  powershell -ExecutionPolicy Bypass -File installer\install-windows.ps1
# Needs no admin rights, Python, Node.js, or Git. Keeps your library separate from the app code.

param(
    [switch]$Uninstall,
    [switch]$Yes,
    [switch]$NoWindow,
    [string]$Ref = ''
)

function Invoke-MyLearningHubInstaller {
    param(
        [bool]$DoUninstall = $false,
        [bool]$AssumeYes = $false,
        [bool]$SkipWindow = $false,
        [string]$GitRef = ''
    )

    Set-StrictMode -Version Latest
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'

    # Ensure TLS 1.2 for HTTPS downloads on Windows PowerShell 5.1.
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch {}

    $Repo = 'faizanmulla6/My-Learning-Hub'
    $Name = 'My Learning Hub'
    $Publisher = 'Cmech Droid Tech Solutions'
    $PythonVersion = '3.13'
    $NodeLine = 'latest-v24.x'
    $UninstallRegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\MyLearningHub'

    if (-not $GitRef) {
        $GitRef = if ($env:HUB_REF) { $env:HUB_REF } else { 'main' }
    }
    $Root = if ($env:HUB_ROOT) { $env:HUB_ROOT } else { Join-Path $env:LOCALAPPDATA $Name }
    $SkipShortcuts = ($env:HUB_NO_SHORTCUTS -eq '1')
    $ShouldSkipWindow = ($SkipWindow -or $env:HUB_NO_WINDOW -eq '1')

    $programsRoot = [Environment]::GetFolderPath('Programs')
    if (-not $programsRoot -and $env:APPDATA) {
        $programsRoot = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    }
    $desktopRoot = [Environment]::GetFolderPath('Desktop')
    if (-not $desktopRoot -and $env:USERPROFILE) {
        $desktopRoot = Join-Path $env:USERPROFILE 'Desktop'
    }
    $StartMenuDir = if ($programsRoot) { Join-Path $programsRoot $Name } else { '' }
    $DesktopShortcut = if ($desktopRoot) { Join-Path $desktopRoot "$Name.lnk" } else { '' }

    function Write-Step { param([string]$Msg) Write-Host "`n$Msg" -ForegroundColor Cyan }
    function Write-Note { param([string]$Msg) Write-Host "  $Msg" -ForegroundColor Gray }
    function Stop-WithError { param([string]$Msg) Write-Host "`n$Msg" -ForegroundColor Red; throw $Msg }

    function Confirm-Choice {
        param([string]$Prompt)
        if ($AssumeYes) { return $true }
        if (-not [Environment]::UserInteractive) {
            Stop-WithError 'Run this in an interactive PowerShell window, or pass -Yes.'
        }
        $ans = Read-Host "`n$Prompt [y/N]"
        return ($ans -match '^(y|yes)$')
    }

    function Get-Download {
        param([string]$Url, [string]$OutFile)
        try {
            Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing -TimeoutSec 120
        } catch {
            Stop-WithError "Could not download $Url`nCheck your connection and run this again.`n$($_.Exception.Message)"
        }
    }

    function Assert-Sha256 {
        param([string]$FilePath, [string]$Expected)
        if (-not $Expected) {
            Stop-WithError 'A checksum could not be read, so the download was not used. Run this again.'
        }
        $actual = (Get-FileHash -Path $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $Expected.Trim().ToLowerInvariant()) {
            Stop-WithError 'A download did not match its published checksum, so it was not used. Run this again.'
        }
    }

    function Get-ArchInfo {
        $arch = $env:PROCESSOR_ARCHITEW6432
        if (-not $arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
        if ($arch -eq 'ARM64') {
            return @{ Uv = 'aarch64'; Node = 'arm64' }
        }
        return @{ Uv = 'x86_64'; Node = 'x64' }
    }

    function Test-NodeNewEnough {
        if (-not (Get-Command npm -ErrorAction SilentlyContinue) -or -not (Get-Command node -ErrorAction SilentlyContinue)) {
            return $false
        }
        try {
            $ver = (& node -p 'process.versions.node' 2>$null).Trim()
            if ($ver -match '^(\d+)\.(\d+)\.') {
                $maj = [int]$Matches[1]
                $min = [int]$Matches[2]
                return (($maj -eq 20 -and $min -ge 19) -or ($maj -eq 22 -and $min -ge 12) -or ($maj -gt 22))
            }
        } catch {}
        return $false
    }

    function Copy-LocalProject {
        param([string]$SourceDir, [string]$DestDir)
        New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
        $excludeDirs = @(
            '.git', '.venv', '.credentials', 'uploads', 'backups',
            'docs', 'pr-screenshots', '.claude', 'node_modules',
            '__pycache__', 'build', 'dist', 'output', '.pytest_cache'
        )
        $excludeFiles = @('.env', '.env.local', 'learning_hub.db', 'learning_hub.db-wal', 'learning_hub.db-shm')
        $robocopyArgs = @(
            $SourceDir, $DestDir, '/E', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NC', '/NS', '/NP',
            '/XD'
        ) + $excludeDirs + @('/XF') + $excludeFiles
        & robocopy.exe @robocopyArgs | Out-Null
        if ($LASTEXITCODE -ge 8) {
            Stop-WithError "Could not copy project files (robocopy exit code $LASTEXITCODE)."
        }
    }

    function Get-AppSource {
        param([string]$TmpDir)
        $dest = Join-Path $TmpDir 'app'
        $scriptRoot = Get-Variable -Name PSScriptRoot -ValueOnly -ErrorAction SilentlyContinue
        if ($scriptRoot) {
            $candidate = Split-Path -Parent $scriptRoot
            if ((Test-Path (Join-Path $candidate 'server\app.py')) -and (Test-Path (Join-Path $candidate 'installer\install-windows.ps1'))) {
                Write-Step "Copying the app from $candidate"
                Copy-LocalProject -SourceDir $candidate -DestDir $dest
                if (-not (Test-Path (Join-Path $dest 'desktop\windows\hub.ps1'))) {
                    Stop-WithError 'This copy of the project has no Windows launcher (desktop\windows\hub.ps1).'
                }
                return $dest
            }
        }

        Write-Step 'Downloading the app'
        $zipPath = Join-Path $TmpDir 'app.zip'
        $extractDir = Join-Path $TmpDir 'extract'
        Get-Download -Url "https://github.com/$Repo/archive/$GitRef.zip" -OutFile $zipPath
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
        $inner = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
        if ($null -eq $inner) {
            Stop-WithError 'The downloaded archive was empty. Run this again.'
        }
        Move-Item -Path $inner.FullName -Destination $dest
        if (-not (Test-Path (Join-Path $dest 'desktop\windows\hub.ps1'))) {
            Stop-WithError 'This version of the app does not include the Windows one-line installer yet.'
        }
        return $dest
    }

    function Get-UvBinary {
        param([string]$TmpDir, [string]$ArchUv)
        $existing = Get-Command uv -ErrorAction SilentlyContinue
        if ($null -ne $existing) { return $existing.Source }

        $file = "uv-$ArchUv-pc-windows-msvc.zip"
        $base = 'https://github.com/astral-sh/uv/releases/latest/download'
        $zip = Join-Path $TmpDir $file
        $sha = Join-Path $TmpDir 'uv.sha256'
        Get-Download -Url "$base/$file" -OutFile $zip
        Get-Download -Url "$base/$file.sha256" -OutFile $sha
        $expected = ((Get-Content -Path $sha -Raw).Trim() -split '\s+')[0]
        Assert-Sha256 -FilePath $zip -Expected $expected

        $uvDir = Join-Path $TmpDir 'uv'
        Expand-Archive -Path $zip -DestinationPath $uvDir -Force
        $uvExe = Get-ChildItem -Path $uvDir -Filter 'uv.exe' -Recurse | Select-Object -First 1
        if ($null -eq $uvExe) {
            Stop-WithError 'uv.exe was not found in the downloaded archive.'
        }
        return $uvExe.FullName
    }

    function Build-HubPages {
        param([string]$TmpDir, [string]$AppDir, [string]$ArchNode)
        Write-Step "Building the app's pages (a minute or two)"
        $savedPath = $env:Path
        try {
            if (-not (Test-NodeNewEnough)) {
                Write-Note 'Using a temporary copy of Node.js (removed afterwards).'
                $base = "https://nodejs.org/dist/$NodeLine"
                $sumsFile = Join-Path $TmpDir 'node.sums'
                Get-Download -Url "$base/SHASUMS256.txt" -OutFile $sumsFile
                $pattern = "win-$ArchNode\.zip$"
                $line = Get-Content -Path $sumsFile | Where-Object { $_ -match $pattern } | Select-Object -First 1
                if (-not $line) {
                    Stop-WithError "Node.js has no download for Windows ($ArchNode)."
                }
                $parts = $line.Trim() -split '\s+'
                $expected = $parts[0]
                $file = $parts[1]
                $nodeZip = Join-Path $TmpDir $file
                Get-Download -Url "$base/$file" -OutFile $nodeZip
                Assert-Sha256 -FilePath $nodeZip -Expected $expected
                $nodeExtract = Join-Path $TmpDir 'node-extract'
                Expand-Archive -Path $nodeZip -DestinationPath $nodeExtract -Force
                $nodeInner = Get-ChildItem -Path $nodeExtract -Directory | Select-Object -First 1
                if ($null -eq $nodeInner) {
                    Stop-WithError 'Temporary Node.js archive could not be extracted.'
                }
                $env:Path = "$($nodeInner.FullName);$env:Path"
            }

            $frontendDir = Join-Path $AppDir 'frontend'
            $buildLog = Join-Path $TmpDir 'build.log'
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            Push-Location $frontendDir
            try {
                & npm ci --no-audit --no-fund *> $buildLog
                if ($LASTEXITCODE -ne 0) {
                    Get-Content -Path $buildLog -Tail 15 -ErrorAction SilentlyContinue | Write-Host
                    Stop-WithError 'The frontend packages could not be installed. Nothing was changed.'
                }
                & npm run build *>> $buildLog
                if ($LASTEXITCODE -ne 0) {
                    Get-Content -Path $buildLog -Tail 15 -ErrorAction SilentlyContinue | Write-Host
                    Stop-WithError 'The pages could not be built. Nothing was changed.'
                }
            } finally {
                Pop-Location
                $ErrorActionPreference = $prevEap
            }

            if (-not (Test-Path (Join-Path $frontendDir 'dist\index.html'))) {
                Stop-WithError 'The pages could not be built (missing dist\index.html). Nothing was changed.'
            }
            $nm = Join-Path $frontendDir 'node_modules'
            if (Test-Path $nm) {
                Remove-Item -Path $nm -Recurse -Force
            }
        } finally {
            $env:Path = $savedPath
        }
    }

    function Install-HubPython {
        param([string]$TmpDir, [string]$AppDir, [string]$ArchUv)
        Write-Step 'Setting up Python'
        $uv = Get-UvBinary -TmpDir $TmpDir -ArchUv $ArchUv
        $env:UV_PYTHON_INSTALL_DIR = Join-Path $Root 'python'
        $env:UV_NO_CONFIG = '1'
        $venvDir = Join-Path $Root 'venv'
        $venvPy = Join-Path $venvDir 'Scripts\python.exe'

        $needVenv = $true
        if (Test-Path $venvPy) {
            try {
                & $venvPy -c '' 2>$null
                if ($LASTEXITCODE -eq 0) { $needVenv = $false }
            } catch {}
        }
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            if ($needVenv) {
                & $uv python install --quiet --no-bin $PythonVersion
                if ($LASTEXITCODE -ne 0) {
                    Stop-WithError 'Python could not be downloaded. Check your connection and run this again.'
                }
                & $uv venv --quiet --clear --seed --managed-python --python $PythonVersion $venvDir
                if ($LASTEXITCODE -ne 0) {
                    Stop-WithError 'Python environment could not be created.'
                }
            }

            $reqArgs = @('pip', 'install', '--quiet', '--python', $venvPy, '-r', (Join-Path $AppDir 'requirements.txt'))
            $mcpReq = Join-Path $AppDir 'requirements-mcp.txt'
            if (Test-Path $mcpReq) {
                $reqArgs += @('-r', $mcpReq)
            }
            & $uv @reqArgs
            if ($LASTEXITCODE -ne 0) {
                Stop-WithError 'The Python packages could not be installed. Check your connection and run this again.'
            }
        } finally {
            $ErrorActionPreference = $prevEap
        }
    }

    function Stop-InstalledHub {
        $hub = Join-Path $Root 'app\desktop\windows\hub.ps1'
        if (Test-Path $hub) {
            try {
                & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hub -Action stop -NoWindow | Out-Null
            } catch {}
        }
    }

    function Move-WithRetry {
        param([string]$Src, [string]$Dst)
        for ($i = 0; $i -lt 5; $i++) {
            try {
                Move-Item -Path $Src -Destination $Dst -Force
                return
            } catch {
                if ($i -eq 4) { throw }
                Start-Sleep -Milliseconds 400
            }
        }
    }

    function Write-LaunchersAndShortcuts {
        $hubScript = Join-Path $Root 'app\desktop\windows\hub.ps1'
        $iconPath = Join-Path $Root 'app\desktop\app.ico'
        $installedInstaller = Join-Path $Root 'app\installer\install-windows.ps1'
        $openVbs = Join-Path $Root 'My Learning Hub.vbs'
        $stopVbs = Join-Path $Root 'Stop My Learning Hub.vbs'

        @(
            'Set sh = CreateObject("WScript.Shell")',
            "sh.Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """"$hubScript"""" -Action open"", 0, False"
        ) | Set-Content -Path $openVbs -Encoding Ascii

        @(
            'Set sh = CreateObject("WScript.Shell")',
            "sh.Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """"$hubScript"""" -Action stop -NoWindow"", 0, True"
        ) | Set-Content -Path $stopVbs -Encoding Ascii

        if ($SkipShortcuts) { return }

        $wsh = New-Object -ComObject WScript.Shell
        $uninstallCmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$installedInstaller`" -Uninstall"

        if ($StartMenuDir) {
            New-Item -ItemType Directory -Path $StartMenuDir -Force | Out-Null

            $scStart = $wsh.CreateShortcut((Join-Path $StartMenuDir "$Name.lnk"))
            $scStart.TargetPath = 'wscript.exe'
            $scStart.Arguments = """$openVbs"""
            $scStart.WorkingDirectory = $Root
            if (Test-Path $iconPath) { $scStart.IconLocation = $iconPath }
            $scStart.Save()

            $scStop = $wsh.CreateShortcut((Join-Path $StartMenuDir "Stop $Name.lnk"))
            $scStop.TargetPath = 'wscript.exe'
            $scStop.Arguments = """$stopVbs"""
            $scStop.WorkingDirectory = $Root
            if (Test-Path $iconPath) { $scStop.IconLocation = $iconPath }
            $scStop.Save()

            $scUn = $wsh.CreateShortcut((Join-Path $StartMenuDir "Uninstall $Name.lnk"))
            $scUn.TargetPath = 'powershell.exe'
            $scUn.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$installedInstaller`" -Uninstall"
            $scUn.WorkingDirectory = $Root
            if (Test-Path $iconPath) { $scUn.IconLocation = $iconPath }
            $scUn.Save()
        }

        if ($DesktopShortcut) {
            $scDesk = $wsh.CreateShortcut($DesktopShortcut)
            $scDesk.TargetPath = 'wscript.exe'
            $scDesk.Arguments = """$openVbs"""
            $scDesk.WorkingDirectory = $Root
            if (Test-Path $iconPath) { $scDesk.IconLocation = $iconPath }
            $scDesk.Save()
        }

        New-Item -Path $UninstallRegPath -Force | Out-Null
        Set-ItemProperty -Path $UninstallRegPath -Name 'DisplayName' -Value $Name
        Set-ItemProperty -Path $UninstallRegPath -Name 'Publisher' -Value $Publisher
        Set-ItemProperty -Path $UninstallRegPath -Name 'InstallLocation' -Value $Root
        if (Test-Path $iconPath) {
            Set-ItemProperty -Path $UninstallRegPath -Name 'DisplayIcon' -Value $iconPath
        }
        Set-ItemProperty -Path $UninstallRegPath -Name 'UninstallString' -Value $uninstallCmd
        Set-ItemProperty -Path $UninstallRegPath -Name 'QuietUninstallString' -Value "$uninstallCmd -Yes"
        Set-ItemProperty -Path $UninstallRegPath -Name 'NoModify' -Value 1 -Type DWord
        Set-ItemProperty -Path $UninstallRegPath -Name 'NoRepair' -Value 1 -Type DWord
    }

    function Uninstall-HubApp {
        Write-Step "Remove $Name"
        Write-Note "Your library stays in $Root\library"
        if (-not (Confirm-Choice 'Remove the app?')) {
            Write-Host "`nNothing was changed."
            return
        }

        Stop-InstalledHub

        if (-not $SkipShortcuts) {
            if ($StartMenuDir -and (Test-Path $StartMenuDir)) { Remove-Item -Path $StartMenuDir -Recurse -Force -ErrorAction SilentlyContinue }
            if ($DesktopShortcut -and (Test-Path $DesktopShortcut)) { Remove-Item -Path $DesktopShortcut -Force -ErrorAction SilentlyContinue }
            if (Test-Path $UninstallRegPath) { Remove-Item -Path $UninstallRegPath -Force -ErrorAction SilentlyContinue }
        }

        foreach ($rel in @('app', 'app.old', 'venv', 'python', 'My Learning Hub.vbs', 'Stop My Learning Hub.vbs', 'server.log', 'server.err.log', 'server.state')) {
            $target = Join-Path $Root $rel
            if (Test-Path $target) {
                Remove-Item -Path $target -Recurse -Force -ErrorAction SilentlyContinue
            }
        }

        Write-Step 'Removed.'
        Write-Note 'To delete your library too, remove this folder:'
        Write-Note $Root
    }

    function Install-HubApp {
        $arch = Get-ArchInfo
        $appDir = Join-Path $Root 'app'
        $libDir = Join-Path $Root 'library'

        Write-Step $Name
        Write-Note "App:     $Root"
        Write-Note "Library: $libDir"
        Write-Note 'Downloads its own Python and packages (~200 MB). No admin rights needed.'
        if (Test-Path $appDir) {
            Write-Note 'This updates the installed version. Your library is kept.'
        }
        if (-not (Confirm-Choice 'Install?')) {
            Write-Host "`nNothing was changed."
            return
        }

        New-Item -ItemType Directory -Path $Root -Force | Out-Null
        $tmpDir = Join-Path $Root (".install-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
        New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

        try {
            $stagedApp = Get-AppSource -TmpDir $tmpDir
            Build-HubPages -TmpDir $tmpDir -AppDir $stagedApp -ArchNode $arch.Node
            Stop-InstalledHub
            Install-HubPython -TmpDir $tmpDir -AppDir $stagedApp -ArchUv $arch.Uv

            $appOld = Join-Path $Root 'app.old'
            if (Test-Path $appOld) { Remove-Item -Path $appOld -Recurse -Force }
            if (Test-Path $appDir) { Move-WithRetry -Src $appDir -Dst $appOld }
            Move-WithRetry -Src $stagedApp -Dst $appDir
            New-Item -ItemType Directory -Path $libDir -Force | Out-Null
            if (Test-Path $appOld) { Remove-Item -Path $appOld -Recurse -Force -ErrorAction SilentlyContinue }

            Write-LaunchersAndShortcuts
        } finally {
            if (Test-Path $tmpDir) {
                Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
            }
        }

        Write-Step "Installed. Open $Name from your Desktop or Start Menu."
        Write-Note "To stop the server, use 'Stop $Name' in the Start Menu."
        Write-Note 'Run this installer again anytime to update. Your library stays safe.'

        if (-not $ShouldSkipWindow) {
            Start-Process -FilePath 'wscript.exe' -ArgumentList @("""$(Join-Path $Root 'My Learning Hub.vbs')""") | Out-Null
        }
    }

    if ($DoUninstall) {
        Uninstall-HubApp
    } else {
        Install-HubApp
    }
}

# Kept on the last line so a download that is cut short runs nothing.
Invoke-MyLearningHubInstaller -DoUninstall:$Uninstall -AssumeYes:$Yes -SkipWindow:$NoWindow -GitRef $Ref
