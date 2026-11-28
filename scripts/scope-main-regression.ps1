$ErrorActionPreference="Stop"
$original=$env:IR_FILE
function Success([string]$file){
    $env:IR_FILE=$file
    & npm.cmd run compile:validate
    if($LASTEXITCODE-ne 0){
        throw "Scope validate failed"
    }
    & npm.cmd run compile:build
    if($LASTEXITCODE-ne 0){
        throw "Scope build failed"
    }
    & npm.cmd run compile:roundtrip
    if($LASTEXITCODE-ne 0){
        throw "Scope roundtrip failed"
    }
    $definition=Get-Content "$PWD\output\compiler\definition.json" -Raw|ConvertFrom-Json
    $scope=$definition.actions.work_scope
    if($scope.type-ne'Scope'){
        throw "Expected Scope"
    }
    if($scope.actions.scope_b.runAfter.scope_a[0]-ne'Succeeded'){
        throw "Internal Scope runAfter missing"
    }
    if($definition.actions.after_scope.runAfter.work_scope[0]-ne'Succeeded'){
        throw "External Scope runAfter missing"
    }
    Write-Host "PASS: Main Scope compiler integration" -ForegroundColor Green
}
function Reject([string]$file){
    $env:IR_FILE=$file
    $o=& npm.cmd run compile:validate 2>&1
    $c=$LASTEXITCODE
    $t=$o|Out-String
    $o|%{
        Write-Host $_
    }
    if($c-eq 0-or$t-notmatch'SCOPE_BRANCH_INVALID'){
        throw "Expected SCOPE_BRANCH_INVALID"
    }
    Write-Host "PASS: Invalid Scope branch rejected" -ForegroundColor Green
}
try{
    Write-Host "`n=== Main Scope integration ===" -ForegroundColor Cyan
    Success "$PWD\examples\compiler-scope-main.json"
    Reject "$PWD\examples\compiler-scope-invalid-branch.json"
    Write-Host "`nScope compiler regression PASSED." -ForegroundColor Green
}
finally{
    if($null-eq$original){
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else{
        $env:IR_FILE=$original
    }
}