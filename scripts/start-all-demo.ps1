param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    [int]$ShowcasePort = 5175,
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

function Test-LocalPort([int]$Port) {
    try {
        $conn = Test-NetConnection -ComputerName "127.0.0.1" -Port $Port -WarningAction SilentlyContinue
        return [bool]$conn.TcpTestSucceeded
    } catch {
        return $false
    }
}

Write-Host ""
Write-Host "================================================================" -ForegroundColor DarkYellow
Write-Host "  发智通 HairDB-AI · 课堂答辩全栈实操 Demo 一键总启动器" -ForegroundColor Yellow
Write-Host "================================================================" -ForegroundColor DarkYellow

# 1. Check LM Studio status (:1234)
try {
    $lmRes = Invoke-RestMethod -Uri "http://127.0.0.1:1234/v1/models" -TimeoutSec 2
    $modelIds = @($lmRes.data | ForEach-Object { $_.id })
    if ($modelIds.Count -gt 0) {
        Write-Host "[LM Studio] 本地推理服务在线，已加载模型: $($modelIds -join ', ')" -ForegroundColor Green
    } else {
        Write-Host "[LM Studio] 服务在线但尚未加载模型（建议运行: lms load qwen4-35b-a3b 或 lms load qwen/qwen3.8-27b）" -ForegroundColor Yellow
    }
} catch {
    Write-Host "[LM Studio] 当前未开启 1234 端口服务 — 系统将以『确定性安全护栏 + 三库规则检索兜底模式』零故障运行！" -ForegroundColor DarkYellow
    Write-Host "            如需开启实时大模型推理，请在 LM Studio 开启 Local Server 并执行: lms load qwen4-35b-a3b" -ForegroundColor Gray
}

# 2. Start Backend FastAPI (:8000)
if (Test-LocalPort $BackendPort) {
    Write-Host "[1/3] 后端 FastAPI 中台已在端口 $BackendPort 运行。" -ForegroundColor Green
} else {
    Write-Host "[1/3] 正在后台窗口启动 FastAPI 三库与安全护栏中台 (:$BackendPort)..." -ForegroundColor Cyan
    $backendScript = Join-Path $PSScriptRoot "start-backend.ps1"
    Start-Process -FilePath "powershell.exe" -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$backendScript`"", "-Port", "$BackendPort" | Out-Null
}

# 3. Start Business Workbench Frontend (:5173)
if (Test-LocalPort $FrontendPort) {
    Write-Host "[2/3] 门店五大业务工作台已在端口 $FrontendPort 运行。" -ForegroundColor Green
} else {
    Write-Host "[2/3] 正在后台窗口启动发智通门店业务工作台 (:$FrontendPort)..." -ForegroundColor Cyan
    $frontendScript = Join-Path $PSScriptRoot "start-frontend.ps1"
    Start-Process -FilePath "powershell.exe" -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$frontendScript`"", "-Port", "$FrontendPort" | Out-Null
}

# 4. Start Supermodel Interactive Presentation (:5175)
$ShowcaseDir = Join-Path $RepoRoot "presentation\3d-showcase"
if (Test-Path $ShowcaseDir) {
    if (Test-LocalPort $ShowcasePort) {
        Write-Host "[3/3] 超模环绕上色展示台已在端口 $ShowcasePort 运行。" -ForegroundColor Green
    } else {
        Write-Host "[3/3] 正在后台窗口启动超模环绕上色展示台 (:$ShowcasePort)..." -ForegroundColor Cyan
        $showcaseScript = Join-Path $PSScriptRoot "start-presentation.ps1"
        Start-Process -FilePath "powershell.exe" -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$showcaseScript`"" | Out-Null
    }
}

# Wait briefly for FastAPI health check
Write-Host ""
Write-Host "正在探活本地 FastAPI 中台 /api/health ..." -ForegroundColor Gray
for ($i = 0; $i -lt 10; $i++) {
    try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$BackendPort/api/health" -TimeoutSec 2
        Write-Host "[就绪] 三库底座已连通：案例 $($h.database.cases_count) 条 | 染膏码 $($h.database.dye_codes_count) 款 | 配方 $($h.database.formulas_count) 套 | 老客 $($h.database.customers_count) 人" -ForegroundColor Green
        break
    } catch {
        Start-Sleep -Seconds 1
    }
}

Write-Host ""
Write-Host "================================================================" -ForegroundColor Green
Write-Host "  门店实际运行业务系统 Demo : http://localhost:$FrontendPort" -ForegroundColor Green
Write-Host "  超模逐帧环绕上色演示展示台 : http://localhost:$ShowcasePort" -ForegroundColor Green
Write-Host "  后端 OpenAPI 接口文档      : http://127.0.0.1:$BackendPort/docs" -ForegroundColor DarkGray
Write-Host "================================================================" -ForegroundColor Green
Write-Host ""

if ($OpenBrowser) {
    Start-Process "http://localhost:$FrontendPort"
    Start-Process "http://localhost:$ShowcasePort"
}
