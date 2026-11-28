$ErrorActionPreference = "Stop"
& powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\regression-runner.ps1"
if ($LASTEXITCODE -ne 0) {
    throw "General regression failed."
}
& powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\dataverse-regression.ps1"
if ($LASTEXITCODE -ne 0) {
    throw "Dataverse regression failed."
}
& powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\condition-regression.ps1"
if ($LASTEXITCODE -ne 0) {
    throw "Condition contract regression failed."
}
& powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\condition-main-regression.ps1"
if ($LASTEXITCODE -ne 0) {
    throw "Main Condition integration regression failed."
}
Write-Host "`nALL V2.3.1 REGRESSION SUITES PASSED." -ForegroundColor Green