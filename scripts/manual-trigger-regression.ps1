$ErrorActionPreference = "Stop"

Write-Host "`n=== Manual trigger Modern Designer compatibility ===" -ForegroundColor Cyan

& npm.cmd run regression:manual-trigger
if ($LASTEXITCODE -ne 0) {
    throw "Manual trigger required array regression failed."
}

Write-Host "PASS: Manual trigger required array regression." -ForegroundColor Green