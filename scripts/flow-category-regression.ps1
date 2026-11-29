$ErrorActionPreference = "Stop"

Write-Host "`n=== Flow categories (TEST excluded from business impact) ===" -ForegroundColor Cyan

& npm.cmd run regression:flow-category
if ($LASTEXITCODE -ne 0) {
    throw "Flow category regression failed."
}

Write-Host "PASS: Flow category regression." -ForegroundColor Green
