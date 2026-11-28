$ErrorActionPreference = "Stop"
Write-Host "`n=== Artifact security policy ===" -ForegroundColor Cyan
& npm.cmd run regression:artifact-security
if ($LASTEXITCODE -ne 0) {
    throw "Artifact security regression failed."
}
Write-Host "PASS: Artifact security policy" -ForegroundColor Green