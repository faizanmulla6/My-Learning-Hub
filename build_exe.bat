@echo off
setlocal
title Build My Learning Hub EXE and Windows Setup Installer
cd /d "%~dp0"

echo ============================================================
echo   My Learning Hub - Build EXE ^& Windows Installer
echo ============================================================

echo [1/4] Generating app icon...
python desktop\make_icon.py
if errorlevel 1 (
    echo ERROR: Failed to generate icon. Make sure Pillow is installed: pip install pillow
    pause
    exit /b 1
)

echo [2/4] Building frontend...
pushd frontend
call npm run build
set BUILD_ERR=%errorlevel%
popd
if %BUILD_ERR% neq 0 (
    echo ERROR: Frontend build failed.
    pause
    exit /b 1
)

echo [3/4] Building MyLearningHub.exe via PyInstaller...
python -m PyInstaller --noconfirm --onefile --windowed ^
    --name "MyLearningHub" ^
    --icon "%~dp0desktop\app.ico" ^
    --distpath "dist" ^
    --workpath "build\pyinstaller" ^
    --specpath "build\pyinstaller" ^
    "desktop\launcher.py"
if errorlevel 1 (
    echo ERROR: PyInstaller build failed. Install it with: pip install pyinstaller
    pause
    exit /b 1
)
echo SUCCESS: Built dist\MyLearningHub.exe

echo [4/4] Checking for Inno Setup 7 / 6 (Windows Installer)...
set "ISCC="
if exist "%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 7\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 7\ISCC.exe"
if not defined ISCC if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"

if defined ISCC (
    "%ISCC%" "installer\MyLearningHub.iss"
    if errorlevel 1 (
        echo ERROR: Inno Setup build failed.
        pause
        exit /b 1
    )
    echo SUCCESS: Installer created in installer\output\MyLearningHub-Setup.exe
) else (
    echo NOTE: Inno Setup 7 / 6 not found. To build the full Windows Setup Installer
    echo       with Desktop shortcut, Control Panel entry, Uninstaller and Safe Updates:
    echo         winget install JRSoftware.InnoSetup
    echo       Then re-run build_exe.bat
)

echo.
echo Done!
pause
