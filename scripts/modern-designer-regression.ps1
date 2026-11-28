$ErrorActionPreference="Stop"
$old=$env:IR_FILE
try{
    $env:IR_FILE="$PWD\examples\compiler-modern-foreach.json"
    & npm.cmd run compile:validate
    if($LASTEXITCODE-ne 0){
        throw "Modern Foreach validation failed"
    }
    & npm.cmd run compile:build
    if($LASTEXITCODE-ne 0){
        throw "Modern Foreach build failed"
    }
    $d=Get-Content "$PWD\output\compiler\definition.json" -Raw|ConvertFrom-Json
    $loop=$d.actions.Process_items
    if(!$loop){
        throw "Process_items normalization missing"
    }
    if($loop.actions.Named_item.inputs-ne"@items('Process_items')"){
        throw "Named items() reference was not rewritten"
    }
    if(!$loop.metadata.operationMetadataId){
        throw "Foreach operationMetadataId missing"
    }
    if(!$loop.actions.Current_item.metadata.operationMetadataId){
        throw "Nested metadata missing"
    }
    Write-Host "PASS: modern Foreach naming/rewrite/metadata" -ForegroundColor Green
    $env:IR_FILE="$PWD\examples\compiler-name-collision.json"
    $o=& npm.cmd run compile:validate 2>&1
    $text=$o|Out-String
    if($LASTEXITCODE-eq 0-or$text-notmatch'NORMALIZED_ACTION_NAME_COLLISION'){
        throw "Collision was not rejected"
    }
    Write-Host "PASS: NORMALIZED_ACTION_NAME_COLLISION" -ForegroundColor Green
}
finally{
    if($null-eq$old){
        Remove-Item Env:IR_FILE -ErrorAction SilentlyContinue
    }
    else{
        $env:IR_FILE=$old
    }
}