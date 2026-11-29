$ErrorActionPreference = "Stop"
Write-Host "`n=== CI delegated credential (secrets -> fresh token) ===" -ForegroundColor Cyan
& npm.cmd run regression:ci-credential
if ($LASTEXITCODE -ne 0) {
    throw "CI credential regression failed."
}
Write-Host "PASS: CI delegated credential contract" -ForegroundColor Green
