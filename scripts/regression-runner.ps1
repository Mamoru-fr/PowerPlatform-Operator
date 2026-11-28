[CmdletBinding()]
param(
[string]$FlowId = "af183d61-9827-f111-8342-0022489a401e",
[string]$SolutionId = "c648c73b-fa1d-f111-8341-6045bdde7f5d",
[string]$IrFile = ".\examples\compiler-hello.json",
[string]$OutputDirectory = ".\output\regression"
)
$ErrorActionPreference = "Stop"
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
    Write-ReportLine "NOTE: native console output intentionally excluded from reports"
    Write-ReportLine "----------------------------------------------------------------"
    $startedAt = Get-Date
    # Native output stays attached to the console.
    # It is never piped, redirected, decoded or copied into the report.
    & npm.cmd @Arguments
    $exitCode = $LASTEXITCODE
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
    Add-Result `
    -Gate $Name `
    -Status $status `
    -ExitCode $exitCode `
    -DurationSeconds $duration.TotalSeconds
    if ($status -eq "PASS") {
        Write-Host "PASS: $Name" -ForegroundColor Green
    }
    else {
        Write-Host "FAIL: $Name" -ForegroundColor Red
    }
}
function Assert-Equal {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [Parameter(Mandatory = $true)]
    $Actual,
    [Parameter(Mandatory = $true)]
    $Expected
    )
    if ($Actual -ne $Expected) {
        throw "Assertion '$Name' failed. Expected '$Expected', got '$Actual'."
    }
    return "$Name = $Expected"
}
function Read-JsonArtifact {
    param(
    [Parameter(Mandatory = $true)]
    [string]$Path
    )
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Required regression artifact not found: $Path"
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
        $PWD `
        "output\connectors\$FlowId.json"
        $irPath = Join-Path `
        $PWD `
        "output\ir\$FlowId.json"
        $roundtripPath = Join-Path `
        $PWD `
        "output\compiler\roundtrip-report.json"
        $workspacePath = Join-Path `
        $PWD `
        "output\workspace-index\$SolutionId\index.json"
        $connector = Read-JsonArtifact $connectorPath
        $ir = Read-JsonArtifact $irPath
        $roundtrip = Read-JsonArtifact $roundtripPath
        $workspace = Read-JsonArtifact $workspacePath
        $assertions.Add((Assert-Equal "connector.count" $connector.count 15))
        $assertions.Add((Assert-Equal "ir.nodes" $ir.nodes.Count 62))
        $assertions.Add((Assert-Equal "ir.edges" $ir.edges.Count 144))
        $assertions.Add((Assert-Equal "ir.opaque" (@($ir.nodes | Where-Object support -eq "opaque").Count) 0))
        $assertions.Add((Assert-Equal "ir.risk" $ir.risk "HIGH"))
        $assertions.Add((Assert-Equal "compiler.equivalent" $roundtrip.equivalent $true))
        $assertions.Add((Assert-Equal "compiler.differences" $roundtrip.differences.Count 0))
        $assertions.Add((Assert-Equal "workspace.flows" $workspace.summary.flows 46))
        $assertions.Add((Assert-Equal "workspace.nodes" $workspace.summary.nodes 111))
        $assertions.Add((Assert-Equal "workspace.detailedEdges" $workspace.summary.detailedEdges 432))
        $assertions.Add((Assert-Equal "workspace.impactEdges" $workspace.summary.impactEdges 238))
        $assertions.Add((Assert-Equal "workspace.errors" $workspace.errors.Count 0))
        $assertions.Add((Assert-Equal "workspace.cachedFlows" $workspace.summary.cachedFlows 46))
        $assertions.Add((Assert-Equal "workspace.refreshedFlows" $workspace.summary.refreshedFlows 0))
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
        $message = $_.Exception.Message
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
    $summaryLines = @(
    "",
    "TOTAL: $($script:Results.Count)",
    "PASSED: $passed",
    "FAILED: $failed",
    "Finished: $(Get-Timestamp)",
    "Text report: $script:TextReportPath",
    "JSON report: $script:JsonReportPath"
    )
    foreach ($line in $summaryLines) {
        Write-Host $line
        Write-ReportLine $line
    }
    $report = [PSCustomObject]@{
        version = 3
        generatedAt = (Get-Date).ToString("o")
        repository = $PWD.Path
        flowId = $FlowId
        solutionId = $SolutionId
        irFile = $IrFile
        writeOperations = "DISABLED"
        nativeConsoleCaptured = $false
        encoding = "UTF-8-no-BOM"
        passed = $passed
        failed = $failed
        total = $script:Results.Count
        success = ($failed -eq 0)
        gates = @($script:Results)
    }
    Write-Utf8Text `
    -Path $script:JsonReportPath `
    -Text ($report | ConvertTo-Json -Depth 10)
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
-Text "AGL Power Platform Operator - Regression Report v3`r`n"
$headerLines = @(
"Started: $(Get-Timestamp)",
"Repository: $PWD",
"FlowId: $FlowId",
"SolutionId: $SolutionId",
"IrFile: $IrFile",
"Write operations: DISABLED",
"Native console captured: NO",
"Encoding: UTF-8-no-BOM"
)
foreach ($line in $headerLines) {
    Write-Host $line
    Write-ReportLine $line
}
if (-not (Test-Path -LiteralPath $IrFile)) {
    throw "Required file not found: $IrFile"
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
Write-Summary
if ($script:HasFailure) {
    Write-Host "Regression suite FAILED." -ForegroundColor Red
    exit 1
}
Write-Host "Regression suite PASSED." -ForegroundColor Green
exit 0