$ErrorActionPreference = "Stop"

Write-Host "`n=== Legacy Expression (decision D8) ===" -ForegroundColor Cyan

& npm.cmd run regression:expression-legacy
if ($LASTEXITCODE -ne 0) {
    throw "Legacy Expression regression failed."
}

Write-Host "PASS: Legacy Expression regression." -ForegroundColor Green
