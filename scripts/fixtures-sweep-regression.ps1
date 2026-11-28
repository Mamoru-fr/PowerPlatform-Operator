$ErrorActionPreference = "Stop"
Write-Host "`n=== Fixtures sweep (whole corpus) ===" -ForegroundColor Cyan
& npm.cmd run regression:fixtures-sweep
if ($LASTEXITCODE -ne 0) {
    throw "Fixtures sweep failed."
}
Write-Host "PASS: Fixtures sweep" -ForegroundColor Green
