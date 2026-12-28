param([Parameter(Mandatory)][string]$Stage, [Parameter(Mandatory)][string]$Work)
$ErrorActionPreference = 'Stop'
# 与已发布的同版本 Mac 客户端使用完全相同的镜像，不重新解析可变的 Docker 标签。
$archive = Join-Path $Work 'v1.0.0-images.zip'
$url = 'https://github.com/zhouzheng66/ink_blog/releases/download/v1.0.0/Ink-Blog-v1.0.0-macOS-arm64-Full.zip'
curl.exe --fail --location --retry 3 --proto '=https' --proto-redir '=https' $url -o $archive
if ($LASTEXITCODE) { throw 'Image archive download failed' }
if ((Get-FileHash -LiteralPath $archive).Hash -ne '42b535128b558305aa27a2aa8c11050816e074979a5ba2be1c30d9a0ea9ed57e') {
    throw 'Unexpected image archive checksum'
}
$dest = Join-Path $Stage 'runtime/images'
$null = New-Item -ItemType Directory -Path $dest
$zip = [System.IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($entry in $zip.Entries) {
        if ($entry.FullName -cmatch '/Contents/Resources/images/((nginx-alpine|node-24-alpine)-linux-(amd64|arm64)\.tar(\.json)?)$') {
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $dest $Matches[1]))
        }
    }
} finally { $zip.Dispose() }
if ((Get-ChildItem -LiteralPath $dest).Count -ne 8) { throw 'Missing deployment images' }
foreach ($file in Get-ChildItem "$dest/*.tar") {
    $meta = Get-Content -Raw -LiteralPath "$($file.FullName).json" | ConvertFrom-Json
    if ($meta.sha256 -ne (Get-FileHash -LiteralPath $file.FullName).Hash) { throw "Invalid image $file" }
}
