$ErrorActionPreference = "Stop"

Write-Host "`n=== Semantic patcher (plan/apply/rollback write path) ===" -ForegroundColor Cyan

& npm.cmd run regression:patcher
if ($LASTEXITCODE -ne 0) {
    throw "Semantic patcher regression failed."
}

Write-Host "PASS: Semantic patcher regression." -ForegroundColor Green
