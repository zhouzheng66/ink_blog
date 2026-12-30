param([Parameter(Mandatory)][string]$Work)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$out = (Resolve-Path -LiteralPath (Join-Path $Work 'out')).Path
$version = (Get-Content "$PSScriptRoot/../../package.json" -Raw | ConvertFrom-Json).version
$prefix = "Ink-Blog-v$version-Windows-x64"
$sandbox = (New-Item -ItemType Directory -Path (Join-Path $Work '验证 目录')).FullName
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\InkBlog.Windows_is1'

function Invoke-InkSetup([string]$File, [string]$Step, [string]$Target) {
    $logFile = Join-Path $sandbox "$Step.log"
    $options = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG=`"$logFile`""
    if ($Target) { $options += " /SP- /NOICONS /DIR=`"$Target`"" }
    Write-Host "Testing $Step"
    $setup = Start-Process -FilePath $File -ArgumentList $options -PassThru -Wait
    if ($setup.ExitCode -ne 0) {
        if (Test-Path -LiteralPath $logFile) { Get-Content -LiteralPath $logFile -Tail 30 }
        throw "$Step failed with exit code $($setup.ExitCode)"
    }
}

function Test-InkPackage([string]$Root, [string]$Edition) {
    Write-Host "Testing $Edition in $Root"
    $marker = Get-Content -LiteralPath (Join-Path $Root 'INK-NEW-PROJECT.json') -Raw | ConvertFrom-Json
    if ($marker.version -ne 1) { throw "$Edition has an invalid new project marker" }
    $posts = Join-Path $Root 'src/content/posts'
    if (@(Get-ChildItem -LiteralPath $posts -Force).Count -ne 0) { throw "$Edition contains unexpected articles" }
    $images = Join-Path $Root 'runtime/images'
    if ($Edition -eq 'Full') {
        if (@(Get-ChildItem -LiteralPath $images -File).Count -ne 8) { throw 'Expected four images and four manifests' }
        foreach ($image in 'node:24-alpine', 'nginx:alpine') {
            foreach ($arch in 'amd64', 'arm64') {
                $archive = Join-Path $images "$($image.Replace(':','-'))-linux-$arch.tar"
                $meta = Get-Content -LiteralPath "$archive.json" -Raw | ConvertFrom-Json
                if ($meta.image -ne $image -or $meta.arch -ne $arch -or $meta.sha256 -ne (Get-FileHash -LiteralPath $archive).Hash) {
                    throw "Incorrect image or checksum: $archive"
                }
            }
        }
    } elseif (Test-Path -LiteralPath $images) { throw "$Edition unexpectedly contains deployment images" }
    & "$PSScriptRoot/launcher-test.ps1" -Root $Root
}

# 便携版在真实解压目录运行，避免使用打包机的 node_modules 和本地稿件。
# 仅保留系统工具，避免全局的 Node.js 或 npm 掩盖缺少的依赖。
$zipTool = (Get-Command 7z.exe -CommandType Application | Select-Object -First 1).Source
$oldPath = $env:PATH
try {
    $env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
    & $zipTool x -y -bso0 "-o$sandbox" "$out/$prefix-Portable.zip"
    $portable = Join-Path $sandbox 'InkBlog'
    Test-InkPackage $portable 'Portable'
    try {
        & "$portable/runtime/node.exe" "$PSScriptRoot/test-studio.mjs" $portable --edge
    } catch {
        Get-Content -LiteralPath "$portable/.ink/windows-launcher.log" -Tail 30
        throw
    }
    Push-Location -LiteralPath $portable
    try {
        $check = @'
import { resolve } from 'node:path';
import { createPublisher } from './tools/release/index.mjs';
const { nextCount, skipped, warnings, files } = await createPublisher({
  root: resolve('.ink/verify'), origin: 'https://ink.local.test'
}).check();
console.log({ nextCount, skipped, warnings, files });
if (nextCount !== 0 || skipped !== 0 || warnings.length) throw Error('Unexpected site validation result');
'@
        & './runtime/node.exe' --input-type=module -e $check
    } finally { Pop-Location }

    # 两个安装包共用 AppId。逐一安装和卸载，拒绝覆盖机器上已有的安装。
    foreach ($edition in 'Lite', 'Full') {
        if (Test-Path -LiteralPath $uninstallKey) { throw 'Ink Blog is already installed. Use a clean Windows runner.' }
        $target = Join-Path $sandbox $edition
        $setupFile = Join-Path $out "$prefix-$edition.exe"
        $uninstaller = Join-Path $target 'unins000.exe'
        Invoke-InkSetup $setupFile "$edition-install" $target
        try {
            Test-InkPackage $target $edition
            $preserve = @{}
            $draft = New-Item -ItemType Directory -Path (Join-Path $target 'src/content/posts/my-draft')
            $article = Join-Path $draft.FullName 'index.md'
            Set-Content -LiteralPath $article -Value @('---', 'title: 重装测试', 'status: draft', '---', '', '自建草稿') -Encoding utf8
            $preserve[$article] = (Get-FileHash -LiteralPath $article).Hash
            foreach ($relative in 'src/config/profile.json', 'public/mark.svg') {
                $file = Join-Path $target $relative
                if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing seed file: $file" }
                Add-Content -LiteralPath $file -Value '   ' -Encoding utf8
                $preserve[$file] = (Get-FileHash -LiteralPath $file).Hash
            }
            $custom = Join-Path $target 'public/my-resource.txt'
            Set-Content -LiteralPath $custom -Value '用户自定义文件' -Encoding utf8
            $preserve[$custom] = (Get-FileHash -LiteralPath $custom).Hash
            # 空站只预置关于页。重装不得补回用户已经删除的页面。
            $removed = Join-Path $target 'src/content/pages/about.md'
            Move-Item -LiteralPath $removed -Destination (Join-Path $sandbox "$edition-removed")
            Invoke-InkSetup $setupFile "$edition-reinstall" $target
            if (Test-Path -LiteralPath $removed) { throw "$edition restored a removed page" }
            foreach ($file in $preserve.Keys) {
                if ((Get-FileHash -LiteralPath $file).Hash -ne $preserve[$file]) { throw "Reinstall changed $file" }
            }
        } finally {
            if (Test-Path -LiteralPath $uninstaller) { Invoke-InkSetup $uninstaller "$edition-uninstall" }
        }
        if (Test-Path -LiteralPath "$target/InkBlog.exe") { throw "$edition did not uninstall" }
        foreach ($file in $preserve.Keys) {
            if ((Get-FileHash -LiteralPath $file).Hash -ne $preserve[$file]) { throw "Uninstall changed $file" }
        }
    }
} finally { $env:PATH = $oldPath }

$checksums = foreach ($suffix in 'Lite.exe', 'Full.exe', 'Portable.zip') {
    $name = "$prefix-$suffix"
    $hash = (Get-FileHash -LiteralPath (Join-Path $out $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $name"
}
[IO.File]::WriteAllText("$out/$prefix-SHA256SUMS.txt", ($checksums -join "`n") + "`n", [Text.Encoding]::ASCII)
$checksums
