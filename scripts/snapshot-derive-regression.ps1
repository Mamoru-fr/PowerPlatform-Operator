$ErrorActionPreference = "Stop"

Write-Host "`n=== Snapshot derivation presets ===" -ForegroundColor Cyan
& npm.cmd run check
if ($LASTEXITCODE -ne 0) {
    throw "TypeScript check failed before snapshot derivation regression."
}

Write-Host "PASS: Snapshot derivation sources compile." -ForegroundColor Green