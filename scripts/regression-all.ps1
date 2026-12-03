$ErrorActionPreference = "Stop"

Write-Host "`n=== Maintainability gate ===" -ForegroundColor Cyan
& npm.cmd run maintainability:check
if ($LASTEXITCODE -ne 0) {
    throw "Maintainability check failed."
}

$tests = @(
    "identity-regression.ps1",
    "ci-credential-regression.ps1",
    "error-catalog-regression.ps1",
    "fixtures-sweep-regression.ps1",
    "artifact-security-regression.ps1",
    "manual-trigger-regression.ps1",
    "patcher-regression.ps1",
    "fields-regression.ps1",
    "live-solution-regression.ps1",
    "expression-legacy-regression.ps1",
    "code-first-regression.ps1",
    "flow-category-regression.ps1",
    "regression-runner.ps1",
    "workspace-cache-regression.ps1",
    "dataverse-regression.ps1",
    "condition-regression.ps1",
    "condition-main-regression.ps1",
    "scope-main-regression.ps1",
    "foreach-main-regression.ps1",
    "foreach-context-regression.ps1",
    "modern-designer-regression.ps1",
    "container-registry-regression.ps1",
    "switch-regression.ps1",
    "until-regression.ps1",
    "hold-safety-regression.ps1",
    "matrix-regression.ps1",
    "snapshot-derive-regression.ps1",
    "mcp-server-regression.ps1"
)

foreach ($test in $tests) {
    & powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\$test"
    if ($LASTEXITCODE -ne 0) {
        throw "$test failed."
    }
}

$package = Get-Content "$PSScriptRoot\..\package.json" -Raw | ConvertFrom-Json
Write-Host "`nALL $($package.version) REGRESSION SUITES PASSED." -ForegroundColor Green