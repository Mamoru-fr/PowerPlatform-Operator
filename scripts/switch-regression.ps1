$ErrorActionPreference = "Stop"

Write-Host "`n=== Main Switch integration ===" -ForegroundColor Cyan
& npm.cmd run regression:switch
if ($LASTEXITCODE -ne 0) {
    throw "Switch regression failed."
}
& npm.cmd run regression:switch-roundtrip
if ($LASTEXITCODE -ne 0) {
    throw "Switch semantic round-trip regression failed."
}
Write-Host "PASS: Main Switch compiler integration and round-trip" -ForegroundColor Green