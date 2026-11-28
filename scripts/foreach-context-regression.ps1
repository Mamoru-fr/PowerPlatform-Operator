$ErrorActionPreference = "Stop"
$originalIrFile = $env:IR_FILE
function Invoke-ForeachContextSuccess {
    $env:IR_FILE = "$PWD\examples\compiler-foreach-item.json"
    & npm.cmd run compile:validate
    if ($LASTEXITCODE -ne 0) {
        throw "Foreach context validation failed."
    }
    & npm.cmd run compile:roundtrip
    if ($LASTEXITCODE -ne 0) {
        throw "Foreach context round-trip failed."
    }
    Write-Host "PASS: item() and items() context round-trip" -ForegroundColor Green
}
function Invoke-ExpectedValidationCode {
    param(
    [Parameter(Mandatory = $true)]
    [string]$File,
    [Parameter(Mandatory = $true)]
    [string]$Code
    )
    $env:IR_FILE = $File
    $output = & npm.cmd run compile:validate 2>&1
    $exitCode = $LASTEXITCODE
    $text = $output | Out-String
    $output | ForEach-Object {
        Write-Host $_
    }
    if ($exitCode -eq 0 -or $text -notmatch [regex]::Escape($Code)) {
        throw "Expected validation code $Code."
    }
    Write-Host "PASS: $Code" -ForegroundColor Green
}
try {
    Invoke-ForeachContextSuccess
    Invoke-ExpectedValidationCode `
    -File "$PWD\examples\compiler-item-outside.json" `
    -Code "ITERATION_CONTEXT_MISSING"
    Invoke-ExpectedValidationCode `
    -File "$PWD\examples\compiler-items-unknown.json" `
    -Code "LOOP_TARGET_NOT_FOUND"
    Write-Host "`nForeach context regression PASSED." -ForegroundColor Green
}
finally {
    if ($null -eq $originalIrFile) {
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else {
        $env:IR_FILE = $originalIrFile
    }
}