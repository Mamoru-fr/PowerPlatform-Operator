$ErrorActionPreference = "Stop"

Write-Host "`n=== Jupiter core utility brick (core/fields.ts) ===" -ForegroundColor Cyan

& npm.cmd run regression:fields
if ($LASTEXITCODE -ne 0) {
    throw "Core fields regression failed."
}

Write-Host "PASS: Core fields regression." -ForegroundColor Green
