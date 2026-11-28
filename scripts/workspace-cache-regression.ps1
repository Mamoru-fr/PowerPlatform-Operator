$ErrorActionPreference = "Stop"
Write-Host "`n=== Workspace etag-first cache (live) ===" -ForegroundColor Cyan
& npm.cmd run regression:workspace-cache
if ($LASTEXITCODE -ne 0) {
    throw "Workspace cache regression failed."
}
Write-Host "PASS: Workspace etag-first cache" -ForegroundColor Green
