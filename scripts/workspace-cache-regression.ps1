$ErrorActionPreference = "Stop"
if (-not $env:SOLUTION_ID) {
    $env:SOLUTION_ID = "c648c73b-fa1d-f111-8341-6045bdde7f5d"
}
Write-Host "`n=== Workspace etag-first cache (live) ===" -ForegroundColor Cyan
& npm.cmd run regression:workspace-cache
if ($LASTEXITCODE -ne 0) {
    throw "Workspace cache regression failed."
}
Write-Host "PASS: Workspace etag-first cache" -ForegroundColor Green
