; 将可编辑内容和程序分开处理，重装、切换版本及卸载均保留原稿。
[Setup]
AppId=InkBlog.Windows
AppName=Ink Blog
AppVersion={#Version}
AppVerName=Ink Blog {#Version} {#Edition}
VersionInfoVersion={#Version}.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\InkBlog
DisableDirPage=no
DefaultGroupName=Ink Blog
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\InkBlog.exe
OutputDir={#Output}
OutputBaseFilename=Ink-Blog-v{#Version}-Windows-x64-{#Edition}
SetupIconFile={#Stage}\runtime\Ink.ico
#if Edition == "Lite"
Compression=lzma2/ultra64
#else
Compression=lzma2/fast
#endif
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Dirs]
Name: "{app}\src\content\posts"; Flags: uninsneveruninstall

[Files]
Source: "{#Stage}\INK-NEW-PROJECT.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall; Check: SeedPosts
Source: "{#Stage}\*"; DestDir: "{app}"; Excludes: "\INK-NEW-PROJECT.json,\src\content\*,\src\config\*,\public\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Stage}\src\content\*"; DestDir: "{app}\src\content"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs uninsneveruninstall; Check: SeedPosts
Source: "{#Stage}\src\config\*"; DestDir: "{app}\src\config"; Flags: onlyifdoesntexist recursesubdirs uninsneveruninstall
Source: "{#Stage}\public\*"; DestDir: "{app}\public"; Flags: onlyifdoesntexist recursesubdirs uninsneveruninstall

[Icons]
Name: "{group}\Ink Blog"; Filename: "{app}\InkBlog.exe"; WorkingDir: "{app}"
Name: "{group}\Ink Blog - Files"; Filename: "{app}"
Name: "{autodesktop}\Ink Blog"; Filename: "{app}\InkBlog.exe"; WorkingDir: "{app}"; Check: not WizardSilent

[Run]
Filename: "{app}\InkBlog.exe"; Description: "Start Ink Blog"; Flags: postinstall nowait skipifsilent

[Code]
var
  FirstInstall: Boolean;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  FirstInstall := not DirExists(ExpandConstant('{app}\src\content'));
end;

function SeedPosts: Boolean;
begin
  Result := FirstInstall;
end;
