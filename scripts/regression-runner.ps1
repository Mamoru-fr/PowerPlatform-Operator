[CmdletBinding()]
param(
[string]$FlowId = $env:TEST_FLOW_ID,
[string]$SolutionId = $env:SOLUTION_ID,
[string]$IrFile = ".\examples\compiler-hello.json",
[string]$OutputDirectory = ".\output\regression"
)
$ErrorActionPreference = "Stop"
trap {
    Write-Host "Regression runner failed."
    exit 1
}
if ($PSBoundParameters.ContainsKey("FlowId")) {
    if ([string]::IsNullOrWhiteSpace($FlowId)) {
        [Console]::Error.WriteLine("Missing TEST_FLOW_ID.")
        exit 2
    }
    $env:TEST_FLOW_ID = $FlowId
}
if ($PSBoundParameters.ContainsKey("SolutionId")) {
    if ([string]::IsNullOrWhiteSpace($SolutionId)) {
        [Console]::Error.WriteLine("Missing SOLUTION_ID.")
        exit 2
    }
    $env:SOLUTION_ID = $SolutionId
}
$ids = @'
    import { getRequiredEnvironmentValue } from "./src/lib/core/environment.ts";
    import { parseFlowId, parseSolutionId } from "./src/lib/core/identifiers.ts";
    import { getOutputDirectory } from "./src/lib/core/output-directory.ts";
    function requiredId(name, parser, missing, invalid) {
        let value;
        try { value = getRequiredEnvironmentValue(name); } catch { process.exit(missing); }
        try { return parser(value); } catch { process.exit(invalid); }
    }
    const flow = requiredId("TEST_FLOW_ID", parseFlowId, 11, 12);
    const solution = requiredId("SOLUTION_ID", parseSolutionId, 13, 14);
    console.log(JSON.stringify({ flow, solution, outputDirectory: getOutputDirectory() }));
'@ | & node --import tsx --input-type=module 2>$null
if ($LASTEXITCODE -ne 0) {
    $message = switch ($LASTEXITCODE) {
        11 { "Missing TEST_FLOW_ID." }
        12 { "Invalid TEST_FLOW_ID." }
        13 { "Missing SOLUTION_ID." }
        14 { "Invalid SOLUTION_ID." }
        default { "Regression identifier preflight failed." }
    }
    [Console]::Error.WriteLine($message)
    exit 2
}
$resolvedIds = $ids | ConvertFrom-Json
$FlowId = $resolvedIds.flow
$SolutionId = $resolvedIds.solution
$ArtifactDirectory = $resolvedIds.outputDirectory
$script:HasFailure = $false
$script:Results = [System.Collections.Generic.List[object]]::new()
$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
function Get-Timestamp {
    return (Get-Date).ToString("yyyy-MM-dd HH:mm:ss.fff zzz")
}
function Write-Utf8Text {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Path,
    [Parameter(Mandatory = $true)]
    [AllowEmptyString()]
    [string]$Text,
    [switch]$Append
    )
    if ($Append) {
        [System.IO.File]::AppendAllText(
        $Path,
        $Text,
        $script:Utf8NoBom
        )
        return
    }
    [System.IO.File]::WriteAllText(
    $Path,
    $Text,
    $script:Utf8NoBom
    )
}
function Write-ReportLine {
    param([string]$Message = "")
    Write-Utf8Text `
    -Path $script:TextReportPath `
    -Text ($Message + [Environment]::NewLine) `
    -Append
}
function Write-ConsoleAndReport {
    param([string]$Message = "")
    Write-Host $Message
    Write-ReportLine $Message
}
function Add-Result {
    param(
    [string]$Gate,
    [string]$Status,
    [int]$ExitCode,
    [double]$DurationSeconds,
    [string[]]$Assertions = @()
    )
    $script:Results.Add([PSCustomObject]@{
        gate = $Gate
        status = $Status
        exitCode = $ExitCode
        durationSeconds = [Math]::Round($DurationSeconds, 2)
        assertions = $Assertions
    }
    )
    if ($Status -ne "PASS") {
        $script:HasFailure = $true
    }
}
function Invoke-RegressionGate {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments
    )
    Write-Host ""
    Write-Host "================================================================" -ForegroundColor DarkGray
    Write-Host "GATE: $Name" -ForegroundColor Cyan
    Write-Host "COMMAND: npm $($Arguments -join ' ')" -ForegroundColor DarkGray
    Write-Host "----------------------------------------------------------------" -ForegroundColor DarkGray
    Write-ReportLine ""
    Write-ReportLine "================================================================"
    Write-ReportLine "GATE: $Name"
    Write-ReportLine "STARTED: $(Get-Timestamp)"
    Write-ReportLine "COMMAND: npm $($Arguments -join ' ')"
    Write-ReportLine "NOTE: sortie masquée pour confidentialité"
    Write-ReportLine "----------------------------------------------------------------"
    $startedAt = Get-Date
    $previousPreference = $ErrorActionPreference
    $exitCode = 1
    try {
        $ErrorActionPreference = "Continue"
        $global:LASTEXITCODE = 1
        if ($IsWindows -or $PSVersionTable.PSVersion.Major -lt 6) {
            & npm.cmd @Arguments *> $null
        } else {
            & npm @Arguments *> $null
        }
        $exitCode = $LASTEXITCODE
    }
    catch {
        $exitCode = 1
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }
    $duration = (Get-Date) - $startedAt
    $status = if ($exitCode -eq 0) {
        "PASS"
    }
    else {
        "FAIL"
    }
    Write-ReportLine "STATUS: $status"
    Write-ReportLine "EXIT CODE: $exitCode"
    Write-ReportLine ("DURATION: {0:N2} s" -f $duration.TotalSeconds)
    Write-ReportLine "FINISHED: $(Get-Timestamp)"
    $gateAssertions = @()
    if ($status -eq "FAIL") {
        $gateAssertions = @("sortie masquée pour confidentialité")
    }
    Add-Result `
    -Gate $Name `
    -Status $status `
    -ExitCode $exitCode `
    -DurationSeconds $duration.TotalSeconds `
    -Assertions $gateAssertions
    if ($status -eq "PASS") {
        Write-Host "PASS: $Name" -ForegroundColor Green
    }
    else {
        Write-Host "FAIL: $Name (exit=$exitCode; sortie masquée pour confidentialité)" -ForegroundColor Red
    }
}
function Assert-Invariant {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [Parameter(Mandatory = $true)]
    [bool]$Condition
    )
    if (-not $Condition) {
        throw "Assertion failed."
    }
    return $Name
}
function Read-JsonArtifact {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Path
    )
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Required regression artifact not found."
    }
    return Get-Content `
    -LiteralPath $Path `
    -Raw `
    -Encoding UTF8 |
    ConvertFrom-Json
}
function Invoke-ArtifactAssertions {
    Write-Host ""
    Write-Host "================================================================" -ForegroundColor DarkGray
    Write-Host "GATE: Artifact baseline assertions" -ForegroundColor Cyan
    Write-ReportLine ""
    Write-ReportLine "================================================================"
    Write-ReportLine "GATE: Artifact baseline assertions"
    Write-ReportLine "----------------------------------------------------------------"
    $startedAt = Get-Date
    $assertions = [System.Collections.Generic.List[string]]::new()
    try {
        $connectorPath = Join-Path `
        $ArtifactDirectory `
        "connectors\$FlowId.json"
        $irPath = Join-Path `
        $ArtifactDirectory `
        "ir\$FlowId.json"
        $roundtripPath = Join-Path `
        $ArtifactDirectory `
        "compiler\roundtrip-report.json"
        $workspacePath = Join-Path `
        $ArtifactDirectory `
        "workspace-index\$SolutionId\index.json"
        $connector = Read-JsonArtifact $connectorPath
        $ir = Read-JsonArtifact $irPath
        $roundtrip = Read-JsonArtifact $roundtripPath
        $workspace = Read-JsonArtifact $workspacePath
        $countIsInteger = $connector.count -is [int] -or $connector.count -is [long]
        $flowsIsInteger = $workspace.summary.flows -is [int] -or $workspace.summary.flows -is [long]
        $cachedIsInteger = $workspace.summary.cachedFlows -is [int] -or $workspace.summary.cachedFlows -is [long]
        $refreshedIsInteger = $workspace.summary.refreshedFlows -is [int] -or $workspace.summary.refreshedFlows -is [long]
        $assertions.Add((Assert-Invariant "connector.count is nonnegative" ($countIsInteger -and $connector.count -ge 0)))
        $assertions.Add((Assert-Invariant "ir.nodes and ir.edges are arrays" (($ir.nodes -is [array]) -and ($ir.edges -is [array]))))
        $assertions.Add((Assert-Invariant "ir.opaque = 0" (@($ir.nodes | Where-Object { $null -eq $_ -or $_.support -eq "opaque" }).Count -eq 0)))
        $assertions.Add((Assert-Invariant "compiler.equivalent = true" (($roundtrip.equivalent -is [bool]) -and $roundtrip.equivalent)))
        $assertions.Add((Assert-Invariant "compiler.differences = 0" (($roundtrip.differences -is [array]) -and $roundtrip.differences.Count -eq 0)))
        $assertions.Add((Assert-Invariant "workspace.flows >= 46" ($flowsIsInteger -and $workspace.summary.flows -ge 46)))
        $assertions.Add((Assert-Invariant "workspace.errors = 0" (($workspace.errors -is [array]) -and $workspace.errors.Count -eq 0)))
        $assertions.Add((Assert-Invariant "workspace.cachedFlows = workspace.flows" ($cachedIsInteger -and $workspace.summary.cachedFlows -eq $workspace.summary.flows)))
        $assertions.Add((Assert-Invariant "workspace.refreshedFlows = 0" ($refreshedIsInteger -and $workspace.summary.refreshedFlows -eq 0)))
        foreach ($assertion in $assertions) {
            Write-Host "PASS: $assertion" -ForegroundColor Green
            Write-ReportLine "PASS: $assertion"
        }
        $duration = (Get-Date) - $startedAt
        Write-ReportLine "STATUS: PASS"
        Write-ReportLine ("DURATION: {0:N2} s" -f $duration.TotalSeconds)
        Add-Result `
        -Gate "Artifact baseline assertions" `
        -Status "PASS" `
        -ExitCode 0 `
        -DurationSeconds $duration.TotalSeconds `
        -Assertions $assertions.ToArray()
    }
    catch {
        $duration = (Get-Date) - $startedAt
        $message = "Artifact missing, invalid, unreadable, or invariant failed."
        Write-Host "FAIL: $message" -ForegroundColor Red
        Write-ReportLine "FAIL: $message"
        Write-ReportLine "STATUS: FAIL"
        Write-ReportLine ("DURATION: {0:N2} s" -f $duration.TotalSeconds)
        Add-Result `
        -Gate "Artifact baseline assertions" `
        -Status "FAIL" `
        -ExitCode 1 `
        -DurationSeconds $duration.TotalSeconds `
        -Assertions @($message)
    }
}
function Invoke-BaselineAssertions {
    $output = & node --import tsx src/lib/core/regression-baseline-cli.ts 2>$null
    $exitCode = $LASTEXITCODE
    if ([string]::IsNullOrWhiteSpace($output)) {
        $output = "FAIL: Baseline validation could not run."
        $exitCode = 1
    }
    $status = if ($exitCode -eq 0) { "PASS" } elseif ($exitCode -eq 3) { "MISSING" } else { "FAIL" }
    Write-ReportLine ""
    Write-ReportLine "GATE: Verified regression baseline"
    Write-ConsoleAndReport $output
    Write-ReportLine "STATUS: $status"
    Add-Result -Gate "Verified regression baseline" -Status $status -ExitCode $exitCode -DurationSeconds 0 -Assertions @($output)
}
function Write-Summary {
    Write-Host ""
    Write-Host "================================================================" -ForegroundColor DarkGray
    Write-Host "SUMMARY" -ForegroundColor Cyan
    Write-ReportLine ""
    Write-ReportLine "================================================================"
    Write-ReportLine "SUMMARY"
    Write-ReportLine "================================================================"
    foreach ($result in $script:Results) {
        $line = (
        "{0,-30} {1,-4} exit={2} duration={3:N2}s" -f `
        $result.gate,
        $result.status,
        $result.exitCode,
        $result.durationSeconds
        )
        Write-Host $line
        Write-ReportLine $line
    }
    $passed = @($script:Results | Where-Object status -eq "PASS").Count
    $failed = @($script:Results | Where-Object status -eq "FAIL").Count
    $missing = @($script:Results | Where-Object status -eq "MISSING").Count
    $summaryLines = @(
    "",
    "TOTAL: $($script:Results.Count)",
    "PASSED: $passed",
    "FAILED: $failed",
    "MISSING: $missing",
    "Finished: $(Get-Timestamp)"
    )
    foreach ($line in $summaryLines) {
        Write-Host $line
        Write-ReportLine $line
    }
    $report = [PSCustomObject]@{
        version = 3
        generatedAt = (Get-Date).ToString("o")
        repository = "[REDACTED]"
        flowId = "[REDACTED]"
        solutionId = "[REDACTED]"
        irFile = "[REDACTED]"
        writeOperations = "DISABLED"
        nativeConsoleCaptured = $false
        encoding = "UTF-8-no-BOM"
        passed = $passed
        failed = $failed
        missing = $missing
        total = $script:Results.Count
        success = ($failed -eq 0 -and $missing -eq 0)
        gates = @($script:Results)
    }
    try {
        Write-Utf8Text `
        -Path $script:JsonReportPath `
        -Text ($report | ConvertTo-Json -Depth 10)
    }
    catch {
        [Console]::Error.WriteLine("Cannot write JSON report.")
        exit 1
    }
    Write-ConsoleAndReport "Reports written to configured directory."
}
$script:OutputDirectoryPath = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item `
-ItemType Directory `
-Force `
-Path $script:OutputDirectoryPath |
Out-Null
$script:TextReportPath = Join-Path `
$script:OutputDirectoryPath `
"regression-report.txt"
$script:JsonReportPath = Join-Path `
$script:OutputDirectoryPath `
"regression-report.json"
Write-Utf8Text `
-Path $script:TextReportPath `
-Text "Power Platform Operator - Regression Report v3`r`n"
$headerLines = @(
"Started: $(Get-Timestamp)",
"Repository: [REDACTED]",
"FlowId: [REDACTED]",
"SolutionId: [REDACTED]",
"IrFile: [REDACTED]",
"Write operations: DISABLED",
"Native console captured: NO (output suppressed)",
"Encoding: UTF-8-no-BOM"
)
foreach ($line in $headerLines) {
    Write-Host $line
    Write-ReportLine $line
}
if (-not (Test-Path -LiteralPath $IrFile)) {
    throw "Required IR file not found."
}
Remove-Item Env:CONFIRM_WRITE -ErrorAction SilentlyContinue
Remove-Item Env:CONFIRM_PROBE_ROLLBACK -ErrorAction SilentlyContinue
Remove-Item Env:AUTH_DEBUG -ErrorAction SilentlyContinue
$env:FLOW_ID = $FlowId
$env:SOLUTION_ID = $SolutionId
$env:IR_FILE = $IrFile
Invoke-RegressionGate "TypeScript check" @("run", "check")
Invoke-RegressionGate "Command registry" @("run", "command:list")
Invoke-RegressionGate "Connector recognition" @("run", "connector:inspect")
Invoke-RegressionGate "IR import" @("run", "ir:import")
Invoke-RegressionGate "Compiler validation" @("run", "compile:validate")
Invoke-RegressionGate "Compiler build" @("run", "compile:build")
Invoke-RegressionGate "Compiler round-trip" @("run", "compile:roundtrip")
Invoke-RegressionGate "Workspace index first pass" @("run", "workspace:index")
Invoke-RegressionGate "Workspace index cache pass" @("run", "workspace:index")
Invoke-ArtifactAssertions
Invoke-BaselineAssertions
Write-Summary
if ($script:HasFailure) {
    Write-Host "Regression suite FAILED." -ForegroundColor Red
    exit 1
}
Write-Host "Regression suite PASSED." -ForegroundColor Green
exit 0