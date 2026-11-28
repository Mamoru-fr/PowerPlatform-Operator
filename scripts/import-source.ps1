param(
    [Parameter(Mandatory = $false)]
    [string]$InputFile = ".\operator-source.txt",

    [Parameter(Mandatory = $false)]
    [string]$Destination = ".",

    [switch]$DryRun,

    [switch]$Force,

    [switch]$Backup
)

$ErrorActionPreference = "Stop"

function Get-FullPathSafe {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    return [System.IO.Path]::GetFullPath(
        $Path
    )
}

function Test-IsChildPath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Parent,

        [Parameter(Mandatory = $true)]
        [string]$Child
    )

    $parentPath = Get-FullPathSafe $Parent
    $childPath = Get-FullPathSafe $Child

    if (-not $parentPath.EndsWith(
        [System.IO.Path]::DirectorySeparatorChar
    )) {
        $parentPath +=
            [System.IO.Path]::DirectorySeparatorChar
    }

    return $childPath.StartsWith(
        $parentPath,
        [System.StringComparison]::OrdinalIgnoreCase
    )
}

function Get-FileHashHex {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    if (-not (Test-Path $Path)) {
        return $null
    }

    $stream = [System.IO.File]::OpenRead(
        $Path
    )

    try {
        $sha256 =
            [System.Security.Cryptography.SHA256]::Create()

        try {
            $hashBytes =
                $sha256.ComputeHash($stream)

            return (
                [System.BitConverter]::ToString(
                    $hashBytes
                )
            ).Replace("-", "").ToLowerInvariant()
        }
        finally {
            $sha256.Dispose()
        }
    }
    finally {
        $stream.Dispose()
    }
}

if (-not (Test-Path $InputFile)) {
    throw "Source file not found: $InputFile"
}

$inputPath = (Resolve-Path $InputFile).Path

if (-not (Test-Path $Destination)) {
    if ($DryRun) {
        Write-Host (
            "[DRY] Destination would be created: " +
            $Destination
        )
    }
    else {
        New-Item `
            -ItemType Directory `
            -Path $Destination `
            -Force |
            Out-Null
    }
}

$destinationPath = Get-FullPathSafe $Destination

$content = Get-Content `
    -Path $inputPath `
    -Raw `
    -Encoding UTF8

$pattern =
    '(?ms)^===== FILE: (?<path>.+?) =====\s*\r?\n(?<content>.*?)\r?\n===== END FILE ====='

$matches =
    [System.Text.RegularExpressions.Regex]::Matches(
        $content,
        $pattern
    )

if ($matches.Count -eq 0) {
    throw @"
No files found in source document.

Expected format:

===== FILE: src/file.ts =====
content
===== END FILE =====
"@
}

Write-Host ""
Write-Host "Operator Source Import" `
    -ForegroundColor Cyan

Write-Host "----------------------"

Write-Host "PowerShell  : $($PSVersionTable.PSVersion)"
Write-Host "Source      : $inputPath"
Write-Host "Destination : $destinationPath"
Write-Host "Files       : $($matches.Count)"
Write-Host "Dry run     : $DryRun"
Write-Host "Force       : $Force"
Write-Host "Backup      : $Backup"
Write-Host ""

$written = 0
$unchanged = 0
$skipped = 0
$backedUp = 0

$backupRoot = $null

if ($Backup -and -not $DryRun) {
    $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

    $backupRoot = Join-Path `
        $destinationPath `
        ".operator-backup\$timestamp"
}

foreach ($match in $matches) {
    $relativePath =
        $match.Groups["path"].Value.Trim()

    # Transport format always uses "/".
    # Convert it to the current Windows separator.
    $relativePath = $relativePath.Replace(
        "/",
        [System.IO.Path]::DirectorySeparatorChar
    )

    if (
        [System.IO.Path]::IsPathRooted(
            $relativePath
        )
    ) {
        throw "Absolute path rejected: $relativePath"
    }

    $segments = $relativePath -split '[\\/]+'

    if ($segments -contains "..") {
        throw "Parent traversal rejected: $relativePath"
    }

    if (
        $segments -contains ".git" -or
        $segments -contains "node_modules" -or
        $segments -contains "output"
    ) {
        throw "Forbidden project path: $relativePath"
    }

    $targetPath = Get-FullPathSafe (
        Join-Path `
            $destinationPath `
            $relativePath
    )

    if (-not (
        Test-IsChildPath `
            -Parent $destinationPath `
            -Child $targetPath
    )) {
        throw "Path escaped destination: $relativePath"
    }

    $fileContent =
        $match.Groups["content"].Value

    #
    # IMPORTANT:
    # Do NOT unescape characters here.
    #
    # The new exporter writes raw source content.
    # Converting sequences such as '\_' or '\['
    # would risk corrupting legitimate source code.
    #

    $utf8 =
        New-Object System.Text.UTF8Encoding($false)

    $newBytes =
        $utf8.GetBytes($fileContent)

    $newSha =
        [System.Security.Cryptography.SHA256]::Create()

    try {
        $newHashBytes =
            $newSha.ComputeHash($newBytes)

        $newHash = (
            [System.BitConverter]::ToString(
                $newHashBytes
            )
        ).Replace("-", "").ToLowerInvariant()
    }
    finally {
        $newSha.Dispose()
    }

    $existingHash = Get-FileHashHex `
        -Path $targetPath

    if (
        $existingHash -and
        $existingHash -eq $newHash
    ) {
        Write-Host "[SAME]  $relativePath" `
            -ForegroundColor DarkGray

        $unchanged++

        continue
    }

    if ($DryRun) {
        if (Test-Path $targetPath) {
            Write-Host "[DIFF]  $relativePath" `
                -ForegroundColor Yellow
        }
        else {
            Write-Host "[NEW]   $relativePath" `
                -ForegroundColor Green
        }

        continue
    }

    if (
        (Test-Path $targetPath) -and
        -not $Force
    ) {
        Write-Host "[SKIP]  $relativePath" `
            -ForegroundColor Yellow

        $skipped++

        continue
    }

    if (
        $Backup -and
        (Test-Path $targetPath)
    ) {
        $backupPath = Join-Path `
            $backupRoot `
            $relativePath

        $backupDirectory =
            Split-Path `
                $backupPath `
                -Parent

        if (-not (
            Test-Path $backupDirectory
        )) {
            New-Item `
                -ItemType Directory `
                -Path $backupDirectory `
                -Force |
                Out-Null
        }

        Copy-Item `
            -Path $targetPath `
            -Destination $backupPath `
            -Force

        $backedUp++
    }

    $parentDirectory =
        Split-Path `
            $targetPath `
            -Parent

    if (-not (
        Test-Path $parentDirectory
    )) {
        New-Item `
            -ItemType Directory `
            -Path $parentDirectory `
            -Force |
            Out-Null
    }

    [System.IO.File]::WriteAllText(
        $targetPath,
        $fileContent,
        $utf8
    )

    if ($existingHash) {
        Write-Host "[WRITE] $relativePath" `
            -ForegroundColor Yellow
    }
    else {
        Write-Host "[NEW]   $relativePath" `
            -ForegroundColor Green
    }

    $written++
}

Write-Host ""
Write-Host "Import completed." `
    -ForegroundColor Green

Write-Host "Written   : $written"
Write-Host "Unchanged : $unchanged"
Write-Host "Skipped   : $skipped"

if ($Backup) {
    Write-Host "Backed up : $backedUp"

    if ($backupRoot) {
        Write-Host "Backup    : $backupRoot"
    }
}

Write-Host ""

if ($DryRun) {
    Write-Host (
        "Dry run only. No project file was modified."
    ) -ForegroundColor Cyan
}
else {
    Write-Host (
        "Recommended next command: npm run check"
    ) -ForegroundColor Cyan
}