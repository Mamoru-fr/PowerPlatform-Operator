$ErrorActionPreference = "Stop"
Write-Host "`n=== Compiler matrix ===" -ForegroundColor Cyan
& npm.cmd run regression:matrix
if ($LASTEXITCODE -ne 0) {
    throw "Compiler matrix failed. See output/compiler-matrix/report.txt."
}
Write-Host "PASS: Compiler matrix" -ForegroundColor Green