$ErrorActionPreference = "Stop"
$originalIr = $env:IR_FILE
try {
    Write-Host "`n=== Main compiler Condition integration ===" -ForegroundColor Cyan
    $env:IR_FILE = "$PWD\examples\compiler-condition-main.json"
    & npm.cmd run compile:validate
    if ($LASTEXITCODE -ne 0) {
        throw "Main Condition validation failed."
    }
    & npm.cmd run compile:build
    if ($LASTEXITCODE -ne 0) {
        throw "Main Condition build failed."
    }
    & npm.cmd run compile:roundtrip
    if ($LASTEXITCODE -ne 0) {
        throw "Main Condition round-trip failed."
    }
    Write-Host "PASS: Main compiler Condition integration" -ForegroundColor Green
}
finally {
    if ($null -eq $originalIr) {
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else {
        $env:IR_FILE = $originalIr
    }
}