$ErrorActionPreference = "Stop"
$originalIrFile = $env:IR_FILE
try {
    $env:IR_FILE = "$PWD\examples\compiler-nested-foreach-condition.json"
    & npm.cmd run compile:validate
    if ($LASTEXITCODE -ne 0) {
        throw "Nested container validation failed."
    }
    & npm.cmd run compile:build
    if ($LASTEXITCODE -ne 0) {
        throw "Nested container build failed."
    }
    & npm.cmd run compile:roundtrip
    if ($LASTEXITCODE -ne 0) {
        throw "Nested container round-trip failed."
    }
    $definition = Get-Content "$PWD\output\compiler\definition.json" -Raw |
    ConvertFrom-Json
    $loop = $definition.actions.Outer_loop
    if ($loop.type -ne "Foreach") {
        throw "Outer Foreach missing."
    }
    $condition = $loop.actions.Inner_condition
    if ($condition.type -ne "If") {
        throw "Nested Condition missing."
    }
    if (-not $condition.actions.True_compose) {
        throw "TRUE nested leaf missing."
    }
    if (-not $condition.else.actions.False_compose) {
        throw "FALSE nested leaf missing."
    }
    Write-Host "PASS: recursive container registry Foreach -> Condition" -ForegroundColor Green
}
finally {
    if ($null -eq $originalIrFile) {
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else {
        $env:IR_FILE = $originalIrFile
    }
}