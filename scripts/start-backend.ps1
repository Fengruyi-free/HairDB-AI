[CmdletBinding()]
param(
    [string]$Bind = '0.0.0.0',
    [ValidateRange(1, 65535)]
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$backend = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend'
Push-Location -LiteralPath $backend
try {
    $python = Join-Path $backend '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        python -c 'import sys; sys.exit(sys.version_info[:2] != (3, 11))'
        if ($LASTEXITCODE -ne 0) { throw 'Python 3.11 is required.' }
        python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create backend/.venv.' }
    }
    & $python -c 'import sys; sys.exit(sys.version_info[:2] != (3, 11))'
    if ($LASTEXITCODE -ne 0) { throw 'backend/.venv must use Python 3.11.' }
    & $python -c 'import fastapi, uvicorn, PIL, httpx, dotenv, python_multipart, pytest'
    if ($LASTEXITCODE -ne 0) {
        & $python -m pip install --no-cache-dir -r requirements.txt
        if ($LASTEXITCODE -ne 0) { throw 'Could not install backend requirements.' }
    }
    & $python -m uvicorn app.main:app --host $Bind --port $Port
    if ($LASTEXITCODE -ne 0) { throw "Uvicorn exited with code $LASTEXITCODE." }
}
finally {
    Pop-Location
}
