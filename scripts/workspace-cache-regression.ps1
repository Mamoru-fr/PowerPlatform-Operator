$ErrorActionPreference = "Stop"
$solutionId = @'
    import { getRequiredEnvironmentValue } from "./src/lib/core/environment.ts";
    import { parseSolutionId } from "./src/lib/core/identifiers.ts";
    try {
        console.log(parseSolutionId(getRequiredEnvironmentValue("SOLUTION_ID")));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
'@ | & node --import tsx --input-type=module
if ($LASTEXITCODE -ne 0) {
    throw "Invalid SOLUTION_ID."
}
$env:SOLUTION_ID = $solutionId
Write-Host "`n=== Workspace etag-first cache (live) ===" -ForegroundColor Cyan
& npm.cmd run regression:workspace-cache
if ($LASTEXITCODE -ne 0) {
    throw "Workspace cache regression failed."
}
Write-Host "PASS: Workspace etag-first cache" -ForegroundColor Green
