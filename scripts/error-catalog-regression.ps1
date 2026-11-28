$ErrorActionPreference = "Stop"
Write-Host "`n=== Error catalog (decision D6) ===" -ForegroundColor Cyan
& npm.cmd run regression:error-catalog
if ($LASTEXITCODE -ne 0) {
    throw "Error catalog regression failed."
}
Write-Host "PASS: Error catalog complete and wired" -ForegroundColor Green
