#ifndef PayloadDir
  #error Specify the absolute directory of the verified portable package with /DPayloadDir.
#endif
#ifndef ArtifactDir
  #error Specify the absolute output directory with /DArtifactDir.
#endif

[Setup]
AppId={{E575AAD4-EAF0-4250-AF7B-924D954A6961}
AppName=IKUN Studio
AppVersion=2.9.5
AppPublisher=IKUN Studio
AppPublisherURL=https://github.com/Ikun1986/ikun-studio
DefaultDirName={localappdata}\Programs\IKUN Studio
DefaultGroupName=IKUN Studio
DisableDirPage=yes
DisableProgramGroupPage=yes
UsePreviousAppDir=no
PrivilegesRequired=lowest
SetupArchitecture=x64
ArchitecturesAllowed=x64os
MinVersion=10.0
LicenseFile=IKUN-Installation-Terms.txt
SetupIconFile={#PayloadDir}\dist\icon.ico
UninstallDisplayIcon={app}\IKUN Studio.exe
UninstallFilesDir={app}\.uninstall
CloseApplications=yes
RestartApplications=no
ShowLanguageDialog=auto
LanguageDetectionMethod=uilanguage
VersionInfoVersion=2.9.5.0
VersionInfoDescription=IKUN Studio 2.9.5 Windows x64 Setup
Compression=lzma2/fast
SolidCompression=yes
OutputDir={#ArtifactDir}
#ifdef VerifyOnly
Uninstallable=no
CreateUninstallRegKey=no
OutputBaseFilename=IKUN-Studio-2.9.5-verification
#else
OutputBaseFilename=IKUN-Studio-2.9.5-windows-x64-setup
#endif

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[CustomMessages]
english.DotNetMissing=Install Microsoft .NET Framework 4.8 or later before installing IKUN Studio.
chinesesimplified.DotNetMissing=请先安装 Microsoft .NET Framework 4.8 或更新版本，再安装 IKUN Studio。
english.LocalDiskRequired=Choose a local disk with Windows access permissions for the WebView2 runtime.
chinesesimplified.LocalDiskRequired=请使用支持 Windows 文件权限的本地磁盘安装 WebView2 运行时。
english.RuntimePermissionsFailed=Setup could not grant the required permissions to the WebView2 runtime folder. Verify that you have permission to modify this local folder.
chinesesimplified.RuntimePermissionsFailed=无法为 WebView2 运行时文件夹设置所需权限。请检查当前用户是否可以修改本地文件夹的权限。

[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

#ifndef VerifyOnly
[Icons]
Name: "{autoprograms}\IKUN Studio"; Filename: "{app}\IKUN Studio.exe"; WorkingDir: "{app}"
#endif

[Code]
function GetDriveType(RootPath: String): LongWord;
  external 'GetDriveTypeW@kernel32.dll stdcall';

function InitializeSetup: Boolean;
var
  DotNetRelease: Cardinal;
begin
  Result :=
    RegQueryDWordValue(HKLM64, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full',
      'Release', DotNetRelease) and (DotNetRelease >= 528040);
  if not Result then
    SuppressibleMsgBox(CustomMessage('DotNetMissing'), mbError, MB_OK, IDOK);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  RuntimeDir, DriveRoot: String;
  ResultCode: Integer;
begin
  Result := '';
  RuntimeDir := ExpandConstant('{app}\dist\runtime\webview2');
  DriveRoot := AddBackslash(ExtractFileDrive(RuntimeDir));
  if (DriveRoot = '\') or (GetDriveType(DriveRoot) <> 3) then
  begin
    Result := CustomMessage('LocalDiskRequired');
    Exit;
  end;
  if not ForceDirectories(RuntimeDir) then
  begin
    Result := CustomMessage('RuntimePermissionsFailed');
    Exit;
  end;

  { Created runtime files and directories inherit the two AppContainer rules. }
  if not Exec(ExpandConstant('{sys}\icacls.exe'),
    '"' + RuntimeDir + '" /grant *S-1-15-2-1:(OI)(CI)(RX) *S-1-15-2-2:(OI)(CI)(RX) /Q',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode) or (ResultCode <> 0) then
    Result := CustomMessage('RuntimePermissionsFailed');
end;
