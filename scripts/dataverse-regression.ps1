[CmdletBinding()]
param(
[string]$ConnectionReferenceName = "example_sharedcommondataserviceforapps"
)
$ErrorActionPreference = "Stop"
$originalIrFile = $env:IR_FILE
$originalReference = $env:DATAVERSE_CONNECTION_REFERENCE_NAME
function Invoke-ExpectedSuccess {
    param(
    [string]$Name,
    [string]$IrFile
    )
    Write-Host ""
    Write-Host "=== $Name ===" -ForegroundColor Cyan
    $env:IR_FILE = $IrFile
    & npm.cmd run compile:validate
    if ($LASTEXITCODE -ne 0) {
        throw "$Name validation failed."
    }
    & npm.cmd run compile:build
    if ($LASTEXITCODE -ne 0) {
        throw "$Name build failed."
    }
    & npm.cmd run compile:roundtrip
    if ($LASTEXITCODE -ne 0) {
        throw "$Name round-trip failed."
    }
    Write-Host "PASS: $Name" -ForegroundColor Green
}
function Invoke-ExpectedDeleteRejection {
    param([string]$IrFile)
    Write-Host ""
    Write-Host "=== Delete Row rejection ===" -ForegroundColor Cyan
    $env:IR_FILE = $IrFile
    $output = & npm.cmd run compile:validate 2>&1
    $exitCode = $LASTEXITCODE
    $text = ($output | Out-String)
    $output | ForEach-Object {
        Write-Host $_
    }
    if ($exitCode -eq 0) {
        throw "Delete Row validation unexpectedly succeeded."
    }
    if ($text -notmatch "CRITICAL_BRICK_DISABLED") {
        throw "Delete Row failed without CRITICAL_BRICK_DISABLED."
    }
    Write-Host "PASS: Delete Row is explicitly rejected." -ForegroundColor Green
}
try {
    $env:DATAVERSE_CONNECTION_REFERENCE_NAME = $ConnectionReferenceName
    Invoke-ExpectedSuccess `
    -Name "List Rows and Create Row" `
    -IrFile "$PWD\examples\compiler-dataverse.json"
    Invoke-ExpectedSuccess `
    -Name "Row Trigger, Get Row and Update Row" `
    -IrFile "$PWD\examples\compiler-dataverse-trigger.json"
    Invoke-ExpectedDeleteRejection `
    -IrFile "$PWD\examples\compiler-dataverse-delete-rejected.json"
    Write-Host ""
    Write-Host "Dataverse compiler regression PASSED." -ForegroundColor Green
    exit 0
}
finally {
    if ($null -eq $originalIrFile) {
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else {
        $env:IR_FILE = $originalIrFile
    }
    if ($null -eq $originalReference) {
        Remove-Item Env:DATAVERSE_CONNECTION_REFERENCE_NAME `
        -ErrorAction SilentlyContinue
    }
    else {
        $env:DATAVERSE_CONNECTION_REFERENCE_NAME = $originalReference
    }
}