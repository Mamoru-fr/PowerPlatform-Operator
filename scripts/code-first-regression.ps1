$ErrorActionPreference = "Stop"

Write-Host "`n=== Code-first loop (pull/edit/push/verify/undo, live test flow) ===" -ForegroundColor Cyan

& npm.cmd run regression:code-first
if ($LASTEXITCODE -ne 0) {
    throw "Code-first loop regression failed."
}

Write-Host "PASS: Code-first loop regression." -ForegroundColor Green
