$ErrorActionPreference = "Stop"
Write-Host "`n=== Identity service (two-mode auth) ===" -ForegroundColor Cyan
& npm.cmd run regression:identity
if ($LASTEXITCODE -ne 0) {
    throw "Identity regression failed."
}
Write-Host "PASS: Identity service two-mode contract" -ForegroundColor Green
