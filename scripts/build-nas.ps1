# 构建前台/后台两套 H5 并生成 orderbook-nas.zip
$ErrorActionPreference = 'Stop'
$env:PATH = 'C:\Program Files\nodejs;' + $env:PATH
$root = 'c:\AI\VSCode\Project'

Set-Location "$root\client"
Write-Output '=== 构建前台 H5 (client) ==='
npm run build:client
if ($LASTEXITCODE -ne 0) { throw '前台构建失败' }
Remove-Item "$root\client\dist\client" -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item "$root\client\dist\build\h5" "$root\client\dist\client" -Recurse

Write-Output '=== 构建后台 H5 (admin) ==='
npm run build:admin
if ($LASTEXITCODE -ne 0) { throw '后台构建失败' }
Remove-Item "$root\client\dist\admin" -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item "$root\client\dist\build\h5" "$root\client\dist\admin" -Recurse

Write-Output '=== 组装部署包 ==='
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stage = Join-Path $env:TEMP 'orderbook-nas-stage'
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path "$stage\deploy","$stage\server","$stage\client\dist\client","$stage\client\dist\admin" -Force | Out-Null

Copy-Item "$root\deploy\docker-compose.yml","$root\deploy\docker-compose.nas.yml","$root\deploy\nginx.conf","$root\deploy\backup.sh","$root\deploy\.env.example" "$stage\deploy\"
Copy-Item "$root\.dockerignore" "$stage\.dockerignore"
Copy-Item "$root\server\Dockerfile","$root\server\.dockerignore","$root\server\package.json","$root\server\package-lock.json" "$stage\server\"
Copy-Item "$root\server\src" "$stage\server\src" -Recurse
Copy-Item "$root\server\public" "$stage\server\public" -Recurse
Copy-Item "$root\client\dist\client\*" "$stage\client\dist\client\" -Recurse -Force
Copy-Item "$root\client\dist\admin\*" "$stage\client\dist\admin\" -Recurse -Force

$zip = "$root\orderbook-nas.zip"
$tmpZip = "$zip.tmp"
Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
$fs = $null; $arch = $null
try {
    $fs = [System.IO.File]::Open($tmpZip, [System.IO.FileMode]::Create)
    $arch = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
    Get-ChildItem $stage -Recurse -File -Force | ForEach-Object {
        $rel = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
        $entry = $arch.CreateEntry($rel, [System.IO.Compression.CompressionLevel]::Optimal)
        $es = $entry.Open()
        $bytes = [System.IO.File]::ReadAllBytes($_.FullName)
        $es.Write($bytes, 0, $bytes.Length)
        $es.Dispose()
    }
} finally {
    if ($arch) { $arch.Dispose() }
    if ($fs) { $fs.Dispose() }
}
Move-Item $tmpZip $zip -Force
Write-Output "完成: $zip"
Get-Item $zip | Select-Object FullName, Length
