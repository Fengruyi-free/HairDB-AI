$ErrorActionPreference = "Stop"
$ShowcaseDir = Join-Path $PSScriptRoot "..\presentation\3d-showcase"
Set-Location $ShowcaseDir
Write-Host "Starting HairDB-AI 3D Editorial Presentation at http://localhost:5175 ..." -ForegroundColor Yellow
npm run dev
