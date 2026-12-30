# 以管理员身份运行本脚本：安装 SQL Server 2022 Express（混合认证 + TCP）
$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Host '请右键本文件 -> 使用 PowerShell 以管理员身份运行。' -ForegroundColor Red
    exit 1
}

$setup = 'C:\SQL2022\Express_ENU\SETUP.EXE'
if (-not (Test-Path $setup)) {
    Write-Host '未找到已解压的安装介质，请先执行：winget install Microsoft.SQLServer.2022.Express' -ForegroundColor Yellow
    exit 1
}

$saPwd = 'OrderBook@2026'
$admin = "$env:COMPUTERNAME\$env:USERNAME"
$setupArgs = @(
    '/QUIET',
    '/IACCEPTSQLSERVERLICENSETERMS',
    '/ACTION=INSTALL',
    '/FEATURES=SQLEngine',
    '/INSTANCENAME=SQLEXPRESS',
    '/SECURITYMODE=SQL',
    "/SAPWD=$saPwd",
    '/TCPENABLED=1',
    '/NPENABLED=1',
    '/SQLSVCACCOUNT="NT AUTHORITY\SYSTEM"',
    "/SQLSYSADMINACCOUNTS=`"$admin`"",
    '/SKIPRULES=FusionRebootCheck'
)

Write-Host '正在安装 SQL Server 2022 Express，可能需要几分钟，请稍候...' -ForegroundColor Cyan
$proc = Start-Process -FilePath $setup -ArgumentList $setupArgs -Wait -PassThru
Write-Host "安装退出码: $($proc.ExitCode)"

if ($proc.ExitCode -eq 0) {
    Write-Host '安装完成！' -ForegroundColor Green
    Write-Host "服务器: localhost\SQLEXPRESS" -ForegroundColor Green
    Write-Host "登录名: sa" -ForegroundColor Green
    Write-Host "密码:   $saPwd" -ForegroundColor Green
} else {
    Write-Host '安装失败，请查看日志：C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\Log' -ForegroundColor Red
}
