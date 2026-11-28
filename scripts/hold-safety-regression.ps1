$ErrorActionPreference = "Stop"
Write-Host "`n=== Compiler HOLD safety guard ===" -ForegroundColor Cyan
& npm.cmd run regression:hold-safety
if ($LASTEXITCODE -ne 0) {
    throw "Compiler HOLD safety regression failed."
}
Write-Host "PASS: Compiler HOLD safety guard" -ForegroundColor Green