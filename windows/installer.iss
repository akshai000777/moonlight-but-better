; ---------------------------------------------------------------------------
;  Moonlight Web Bridge - Windows 11 installer
;
;  Wraps a self-contained directory (node.exe, ffmpeg.exe, bridge\, web\) in a
;  single .exe, so a Windows 11 machine needs no Node, no ffmpeg, no npm and no
;  build tools. Built by .github/workflows/windows-release.yml, which stages
;  everything into out\stage first; this script only packages and installs it.
;
;  Build locally (Windows):
;     & "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" windows\installer.iss
; ---------------------------------------------------------------------------

#ifndef AppVersion
  #define AppVersion "0.0.0-dev"
#endif

#define AppName "Moonlight Web Bridge"
#define AppPublisher "akshai000777"
#define AppURL "https://github.com/akshai000777/moonlight-but-better"
#define StageDir "..\out\stage"
#define OutputDir "..\out\windows"

[Setup]
; A stable AppId keeps upgrades in place instead of stacking installations.
AppId={{9F3C1A64-8D2B-4E57-A1C0-5B7E9D4F2A18}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
VersionInfoVersion={#AppVersion}
VersionInfoCompany={#AppPublisher}
VersionInfoDescription={#AppName} setup
DefaultDirName={autopf}\{#AppName}
DefaultGroupName=Moonlight Web
DisableProgramGroupPage=yes
DisableDirPage=auto
LicenseFile=..\LICENSE.txt
OutputDir={#OutputDir}
OutputBaseFilename=moonlight-web-bridge-{#AppVersion}-win11-setup
SetupIconFile=moonlight-web.ico
UninstallDisplayIcon={app}\moonlight-web.ico
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; The firewall rule and the All Users startup shortcut both need elevation.
PrivilegesRequired=admin
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
; The console window that runs the bridge would otherwise keep the files locked
; during an upgrade.
CloseApplications=force
RestartApplications=no
AllowNoIcons=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "autostart"; Description: "Start the bridge automatically when I sign in"; GroupDescription: "Options:"
Name: "firewall"; Description: "Open the video path in Windows Firewall (TCP 8770 + UDP for the bridge)"; GroupDescription: "Options:"
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Options:"

[Files]
; Everything the workflow staged: node.exe, ffmpeg.exe, ffprobe.exe, bridge\,
; web\, the .cmd launchers and this README.
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "moonlight-web.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "README-first.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme
Source: "..\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\start-bridge.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\moonlight-web.ico"
Name: "{group}\Open Moonlight Web (this PC)"; Filename: "{app}\open-gui.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\moonlight-web.ico"
Name: "{group}\First run notes"; Filename: "{app}\README-first.txt"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{commonstartup}\{#AppName}"; Filename: "{app}\start-bridge.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\moonlight-web.ico"; Tasks: autostart; Flags: runminimized
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\start-bridge.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\moonlight-web.ico"; Tasks: desktopicon

[Run]
; Two rules, and the second one is the one that matters for video.
;
; TCP 8770 carries the page and the signalling socket. The *media* is UDP on
; ports assigned by ICE, which cannot be pinned to a fixed number, so it is
; allowed per program instead. Without it the browser's connectivity checks are
; dropped, the page loads, the pairing code is accepted, the bridge logs
; "peer state: connected" - and the user watches "Negotiating video..." forever.
;
; Added only when the task is ticked; netsh is silent on success and the install
; continues if it fails, because the bridge still works on localhost.
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Moonlight Web Bridge"" dir=in action=allow protocol=TCP localport=8770"; Flags: runhidden; Tasks: firewall; StatusMsg: "Opening TCP port 8770 in Windows Firewall..."
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Moonlight Web Bridge (media)"" dir=in action=allow protocol=UDP program=""{app}\node.exe"" profile=any"; Flags: runhidden; Tasks: firewall; StatusMsg: "Allowing the bridge's video ports through Windows Firewall..."
Filename: "{app}\open-gui.cmd"; Description: "Open the web GUI now"; Flags: postinstall nowait skipifsilent shellexec
Filename: "{app}\start-bridge.cmd"; Description: "Start the bridge now"; Flags: postinstall nowait skipifsilent shellexec unchecked

[UninstallRun]
; The bridge runs as a console child of a .cmd, so stop it before removing files.
Filename: "{sys}\taskkill.exe"; Parameters: "/F /T /FI ""WINDOWTITLE eq Moonlight Web Bridge*"""; Flags: runhidden; RunOnceId: "StopBridge"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Moonlight Web Bridge"""; Flags: runhidden; RunOnceId: "CloseFirewall"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Moonlight Web Bridge (media)"""; Flags: runhidden; RunOnceId: "CloseFirewallMedia"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
// A tiny courtesy check: if something already answers on 8770, say so instead of
// letting the user wonder why the window closes with EADDRINUSE later.
function PortInUse(): Boolean;
var
  ExitCode: Integer;
begin
  Exec(ExpandConstant('{sys}\cmd.exe'), '/c netstat -ano | findstr /R /C:":8770 .*LISTENING" >nul',
       '', SW_HIDE, ewWaitUntilTerminated, ExitCode);
  Result := ExitCode = 0;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and PortInUse() then
    MsgBox('Something is already listening on TCP port 8770 - most likely another copy of the bridge.'
           + #13#10 + #13#10
           + 'Close it, or start this one on a different port with:'
           + #13#10 + '    start-bridge.cmd --port 8771',
           mbInformation, MB_OK);
end;
