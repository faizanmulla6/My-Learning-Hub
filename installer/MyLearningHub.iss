; My Learning Hub — Upgrade-Safe Windows Installer (Inno Setup 6)
; Features:
;   - Desktop shortcut & Start Menu folder
;   - Control Panel -> Programs and Features entry + full Uninstaller
;   - Fixed AppId so newer versions upgrade cleanly in place
;   - Preserves user data (learning_hub.db, .env, .env.local, uploads\) on update!

#define MyAppName "My Learning Hub"
#define MyAppVersion "1.0.0"
#define MyAppDeveloper "Mohammed Faizan"
#define MyAppPublisher "Cmech Droid Tech Solutions"
#define MyAppURL "http://127.0.0.1:5001"
#define MyAppExeName "MyLearningHub.exe"

[Setup]
AppId={{8F4E2D1A-7C3B-4B9E-A123-6D5E8F9A0B1C}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
AppComments=Developed by {#MyAppDeveloper} — {#MyAppPublisher}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} Installer (by {#MyAppDeveloper})
VersionInfoCopyright=Copyright (c) 2026 {#MyAppDeveloper} / {#MyAppPublisher}
VersionInfoVersion=1.0.0.0
DefaultDirName={localappdata}\Programs\{#MyAppName}
DisableDirPage=no
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=no
CreateUninstallRegKey=yes
UninstallDisplayName={#MyAppName}
UninstallFilesDir={app}\uninstall
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=output
OutputBaseFilename=MyLearningHub-Setup
SetupIconFile=..\desktop\app.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Launcher executable & icon
Source: "..\dist\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\desktop\app.ico"; DestDir: "{app}\desktop"; Flags: ignoreversion

; Backend Python source & dependencies
Source: "..\server\*.py"; DestDir: "{app}\server"; Flags: ignoreversion
Source: "..\requirements.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\.env.example"; DestDir: "{app}"; Flags: ignoreversion

; Built React frontend (includes offline Arabic/Urdu/Quran fonts)
Source: "..\frontend\dist\*"; DestDir: "{app}\frontend\dist"; Flags: ignoreversion recursesubdirs createallsubdirs

; Utility scripts
Source: "..\stop_server.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\start.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\start.ps1"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\desktop\app.ico"
Name: "{group}\Stop Server"; Filename: "{app}\stop_server.bat"; IconFilename: "{app}\desktop\app.ico"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\desktop\app.ico"; Tasks: desktopicon

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  { Stop any running server BEFORE overwriting server\*.py files during an upgrade }
  if FileExists(ExpandConstant('{app}\stop_server.bat')) then
    Exec(ExpandConstant('{app}\stop_server.bat'), '--silent', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;

[Run]
; Optionally install/update Python dependencies on first install
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""if (-not (Get-Command python -ErrorAction SilentlyContinue)) {{ exit 0 }}; if (-not (Test-Path '{app}\.venv')) {{ python -m venv --system-site-packages '{app}\.venv' }}; if (Test-Path '{app}\.venv\Scripts\python.exe') {{ & '{app}\.venv\Scripts\python.exe' -m pip install -r '{app}\requirements.txt' }}"""; StatusMsg: "Setting up Python dependencies..."; Flags: runhidden waituntilterminated
; Launch app after install
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\stop_server.bat"; Parameters: "--silent"; RunOnceId: "StopServer"; Flags: runhidden waituntilterminated

[UninstallDelete]
Type: filesandordirs; Name: "{app}\server\__pycache__"
Type: filesandordirs; Name: "{app}\.venv"
; NOTE: learning_hub.db, .env, .env.local, and uploads\ are intentionally NOT deleted
;       so your lectures, notes, books, and settings stay safe across upgrades and reinstalls!
