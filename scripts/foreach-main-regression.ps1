$ErrorActionPreference="Stop"
$original=$env:IR_FILE
function Success{
    $env:IR_FILE="$PWD\examples\compiler-foreach-main.json"
    & npm.cmd run compile:validate
    if($LASTEXITCODE-ne 0){
        throw "Foreach validate failed"
    }
    & npm.cmd run compile:build
    if($LASTEXITCODE-ne 0){
        throw "Foreach build failed"
    }
    & npm.cmd run compile:roundtrip
    if($LASTEXITCODE-ne 0){
        throw "Foreach roundtrip failed"
    }
    $d=Get-Content "$PWD\output\compiler\definition.json" -Raw|ConvertFrom-Json
    $loop=$d.actions.process_items
    if($loop.type-ne'Foreach'){
        throw "Expected Foreach"
    }
    if($loop.foreach-ne"@createArray('A','B')"){
        throw "Foreach expression differs"
    }
    if($loop.actions.loop_b.runAfter.loop_a[0]-ne'Succeeded'){
        throw "Internal Foreach runAfter missing"
    }
    if($d.actions.after_loop.runAfter.process_items[0]-ne'Succeeded'){
        throw "External Foreach runAfter missing"
    }
    Write-Host "PASS: Main Foreach compiler integration" -ForegroundColor Green
}
function Reject{
    $env:IR_FILE="$PWD\examples\compiler-foreach-invalid.json"
    $o=& npm.cmd run compile:validate 2>&1
    $c=$LASTEXITCODE
    $t=$o|Out-String
    $o|%{
        Write-Host $_
    }
    if($c-eq 0){
        throw "Invalid Foreach passed"
    }
    if($t-notmatch'FOREACH_BRANCH_INVALID'){
        throw "FOREACH_BRANCH_INVALID missing"
    }
    if($t-notmatch'FOREACH_EXPRESSION_MISSING'){
        throw "FOREACH_EXPRESSION_MISSING missing"
    }
    Write-Host "PASS: Invalid Foreach rejected" -ForegroundColor Green
}
try{
    Write-Host "`n=== Main Foreach integration ===" -ForegroundColor Cyan
    Success
    Reject
    Write-Host "`nForeach compiler regression PASSED." -ForegroundColor Green
}
finally{
    if($null-eq$original){
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else{
        $env:IR_FILE=$original
    }
}