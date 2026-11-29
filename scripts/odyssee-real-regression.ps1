$ErrorActionPreference = "Stop"

Write-Host "`n=== Odyssée real (46 flows live, opacity baseline) ===" -ForegroundColor Cyan

& npm.cmd run regression:odyssee-real
if ($LASTEXITCODE -ne 0) {
    throw "Odyssée real regression failed."
}

Write-Host "PASS: Odyssée real regression." -ForegroundColor Green
