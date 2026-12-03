$ErrorActionPreference = "Stop"

Write-Host "`n=== Live solution (46 flows, opacity baseline) ===" -ForegroundColor Cyan

& npm.cmd run regression:live-solution
if ($LASTEXITCODE -ne 0) {
    throw "Live solution regression failed."
}

Write-Host "PASS: Live solution regression." -ForegroundColor Green
