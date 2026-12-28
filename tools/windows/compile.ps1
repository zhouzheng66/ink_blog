param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path -LiteralPath $Root).Path
$runtime = Join-Path $folder 'runtime'
$null = New-Item -ItemType Directory -Force -Path $runtime
$node = (Get-Command node.exe -CommandType Application).Source
if ((& $node -p "process.arch") -ne 'x64') { throw 'Expected Node.js x64' }
Copy-Item -LiteralPath $node -Destination $runtime
Copy-Item -LiteralPath (Join-Path (Split-Path $node) 'LICENSE') -Destination "$runtime/node-LICENSE.txt"
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$sources = (Get-ChildItem -Path "$PSScriptRoot/Launcher*.cs").FullName
$icon = "$runtime/Ink.ico"
node "$PSScriptRoot/icon.mjs" $icon
if ($LASTEXITCODE) { throw 'Cannot create icon' }
& $compiler /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ "/out:$folder/InkBlog.exe" "/win32icon:$icon" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll $sources
if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
