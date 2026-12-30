param([Parameter(Mandatory)][string]$Work)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location "$PSScriptRoot/../.."
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'Expected Ink Blog on Windows x64' }
$work = (New-Item -ItemType Directory -Path $Work).FullName
$stage = (New-Item -ItemType Directory -Path "$work/InkBlog").FullName
$out = (New-Item -ItemType Directory -Path "$work/out").FullName
# 只导出 Git 提交中的运行文件，不复制本机工作区、草稿、测试输出或 SSH 配置。
$files = @(
    'src', ':(exclude)src/content', ':(exclude)src/config/profile.json', 'public', 'ops', 'package.json', 'package-lock.json', 'astro.config.mjs', 'tsconfig.json',
    'tools/packaging', 'tools/client-update', 'tools/ai', 'tools/build.mjs', 'tools/content.mjs', 'tools/release', 'tools/start.mjs',
    'tools/studio', 'tools/ui', 'tools/wall', 'README.md', 'docs/windows.md', 'docs/client-update.md', '.gitignore'
)
git archive --format=tar --output="$work/source.tar" HEAD -- $files
tar.exe -xf "$work/source.tar" -C $stage
& "$PSScriptRoot/compile.ps1" -Root $stage
git rev-parse HEAD | Set-Content "$stage/WINDOWS-SOURCE.txt" -Encoding ascii
Copy-Item -LiteralPath "$stage/docs/windows.md" -Destination "$stage/Windows.txt"
Push-Location $stage
try {
    npm.cmd ci --omit=dev --no-fund --no-audit
    & './runtime/node.exe' tools/packaging/seed.mjs
    & './runtime/node.exe' --input-type=module -e "import {readPosts} from './tools/content.mjs'; const p=await readPosts(); if (p.length!==0) throw Error('Unexpected posts')"
    if ((Test-Path '.ink') -or (Test-Path '.astro') -or (Test-Path '.git')) { throw 'Non-distributable data in stage' }
} finally { Pop-Location }
& "$stage/runtime/node.exe" tools/packaging/update-package.mjs $stage $out "$stage/InkBlog.exe"
if ($LASTEXITCODE) { throw 'Failed to create the signed-update payload' }

# 便携版与轻量安装版具有相同的运行文件，前者仅需解压。
Push-Location $work
try {
    7z.exe a -tzip -mx=7 -mcu=on -bso0 "$out/Ink-Blog-v$version-Windows-x64-Portable.zip" InkBlog
} finally { Pop-Location }

$compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
foreach ($edition in 'Lite', 'Full') {
    if ($edition -eq 'Full') { & "$PSScriptRoot/images.ps1" -Stage $stage -Work $work }
    & $compiler /Qp "/DStage=$stage" "/DOutput=$out" "/DVersion=$version" "/DEdition=$edition" "$PSScriptRoot/installer.iss"
}
Get-ChildItem -LiteralPath $out | Select-Object Name, Length
