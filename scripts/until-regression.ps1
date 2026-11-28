$ErrorActionPreference = "Stop"
Write-Host "`n=== Main Until integration ===" -ForegroundColor Cyan
& npm.cmd run regression:until
if ($LASTEXITCODE -ne 0) {
    throw "Until regression failed."
}
Write-Host "PASS: Main Until compiler integration and round-trip" -ForegroundColor Green