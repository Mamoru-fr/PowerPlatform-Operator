$ErrorActionPreference = "Stop"
$original = $env:CONDITION_IR_FILE
function Invoke-Success([string]$Name, [string]$File) {
    Write-Host "`n=== $Name ===" -ForegroundColor Cyan
    $env:CONDITION_IR_FILE = $File
    & npm.cmd run condition:validate
    if ($LASTEXITCODE -ne 0) {
        throw "$Name validation failed."
    }
    & npm.cmd run condition:build
    if ($LASTEXITCODE -ne 0) {
        throw "$Name build failed."
    }
    & npm.cmd run condition:roundtrip
    if ($LASTEXITCODE -ne 0) {
        throw "$Name round-trip failed."
    }
    Write-Host "PASS: $Name" -ForegroundColor Green
}
function Invoke-Rejection([string]$Name, [string]$File, [string]$Code) {
    Write-Host "`n=== $Name ===" -ForegroundColor Cyan
    $env:CONDITION_IR_FILE = $File
    $output = & npm.cmd run condition:validate 2>&1
    $exitCode = $LASTEXITCODE
    $text = $output | Out-String
    $output | ForEach-Object {
        Write-Host $_
    }
    if ($exitCode -eq 0) {
        throw "$Name unexpectedly succeeded."
    }
    if ($text -notmatch [regex]::Escape($Code)) {
        throw "$Name failed without expected code $Code."
    }
    Write-Host "PASS: $Name rejected with $Code" -ForegroundColor Green
}
try {
    Invoke-Success "Condition TRUE/FALSE round-trip" "$PWD\examples\compiler-condition.json"
    Invoke-Rejection "Missing condition branch" "$PWD\examples\compiler-condition-missing-branch.json" "CONDITION_BRANCH_MISSING"
    Invoke-Rejection "Invalid condition branch" "$PWD\examples\compiler-condition-invalid-branch.json" "CONDITION_BRANCH_INVALID"
    Invoke-Rejection "Multiple container parents" "$PWD\examples\compiler-condition-multiple-parents.json" "MULTIPLE_CONTAINER_PARENTS"
    Write-Host "`nCondition compiler regression PASSED." -ForegroundColor Green
    exit 0
}
finally {
    if ($null -eq $original) {
        Remove-Item Env:CONDITION_IR_FILE -ErrorAction SilentlyContinue
    }
    else {
        $env:CONDITION_IR_FILE = $original
    }
}