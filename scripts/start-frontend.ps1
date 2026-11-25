param(
    [int]$Port = 5173
)

$ErrorActionPreference = "Stop"

# Resolve project root and frontend directory relative to this script
$RepoRoot = Split-Path -Parent $PSScriptRoot
$FrontendDir = Join-Path $RepoRoot "frontend"

if (-not (Test-Path $FrontendDir)) {
    Write-Error "未找到前端目录: $FrontendDir"
    exit 1
}

# Use npm.cmd explicitly so Windows PowerShell Restricted ExecutionPolicy never blocks npm.ps1
$NpmCmd = if (Get-Command "npm.cmd" -ErrorAction SilentlyContinue) { "npm.cmd" } else { "npm" }

if (-not (Get-Command "node" -ErrorAction SilentlyContinue)) {
    Write-Error "未检测到 Node.js，请确认 Node.js v20+ 已安装并加入 PATH。"
    exit 1
}

$NodeVersion = (& node -v)
Write-Host ""
Write-Host "============================================================" -ForegroundColor DarkYellow
Write-Host "  发智通 HairDB-AI · 阶段 1 响应式门店工作台启动器" -ForegroundColor Yellow
Write-Host "  Node.js: $NodeVersion | 目录: $FrontendDir" -ForegroundColor Gray
Write-Host "============================================================" -ForegroundColor DarkYellow

Push-Location $FrontendDir
try {
    if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
        Write-Host "[1/2] 首次运行未检测到 node_modules，正在自动安装前端依赖..." -ForegroundColor Cyan
        & $NpmCmd install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install 执行失败 (ExitCode: $LASTEXITCODE)"
        }
    } else {
        Write-Host "[1/2] 前端依赖 node_modules 已就绪。" -ForegroundColor Green
    }

    # Detect active LAN IPv4 addresses for Phase 2 mobile / tablet Wi-Fi preview
    $LanIps = @()
    try {
        $LanIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object {
                $_.IPAddress -notlike "127.*" -and
                $_.IPAddress -notlike "169.254.*" -and
                $_.PrefixOrigin -ne "WellKnown"
            } |
            Select-Object -ExpandProperty IPAddress -Unique
    } catch {
        $LanIps = @()
    }

    Write-Host ""
    Write-Host "[2/2] 正在启动 Vite 开发服务器 (0.0.0.0:$Port)..." -ForegroundColor Cyan
    Write-Host "  -> 本机工作台访问: http://localhost:$Port" -ForegroundColor Green
    foreach ($ip in $LanIps) {
        Write-Host "  -> 门店平板/手机局域网访问: http://${ip}:${Port}" -ForegroundColor Green
    }
    Write-Host "  -> 提示: 可在工作台右上角「连接设置」动态配置后端 BaseURL (默认 http://127.0.0.1:8000)" -ForegroundColor DarkGray
    Write-Host ""

    & $NpmCmd run dev -- --host 0.0.0.0 --port $Port
} finally {
    Pop-Location
}
