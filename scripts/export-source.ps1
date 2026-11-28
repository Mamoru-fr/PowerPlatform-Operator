param(
    [string]$OutputFile = ".\operator-source.txt"
)

$ErrorActionPreference = "Stop"

$root = (Get-Location).Path

function Get-RelativePath {
    param(
        [Parameter(Mandatory = $true)]
        [string]$BasePath,

        [Parameter(Mandatory = $true)]
        [string]$TargetPath
    )

    $baseFullPath = [System.IO.Path]::GetFullPath($BasePath)
    $targetFullPath = [System.IO.Path]::GetFullPath($TargetPath)

    if (-not $baseFullPath.EndsWith(
        [System.IO.Path]::DirectorySeparatorChar
    )) {
        $baseFullPath += [System.IO.Path]::DirectorySeparatorChar
    }

    $baseUri = New-Object System.Uri($baseFullPath)
    $targetUri = New-Object System.Uri($targetFullPath)

    $relativeUri = $baseUri.MakeRelativeUri($targetUri)

    $relativePath = [System.Uri]::UnescapeDataString(
        $relativeUri.ToString()
    )

    return $relativePath.Replace(
        "/",
        [System.IO.Path]::DirectorySeparatorChar
    )
}

$rootFiles = @(
    "package.json",
    "tsconfig.json",
    ".gitignore",
    "README.md",
    "ARCHITECTURE.md"
)

$files = @()

foreach ($file in $rootFiles) {
    if (Test-Path $file) {
        $files += Get-Item $file
    }
}

if (Test-Path ".\src") {
    $files += Get-ChildItem `
        -Path ".\src" `
        -Recurse `
        -File
}

if (Test-Path ".\scripts") {
    $files += Get-ChildItem `
        -Path ".\scripts" `
        -Recurse `
        -File
}

$outputPath = [System.IO.Path]::GetFullPath(
    (Join-Path $root $OutputFile)
)

$files = $files |
    Where-Object {
        $_.FullName -ne $outputPath
    } |
    Sort-Object FullName -Unique

$builder = New-Object System.Text.StringBuilder

foreach ($file in $files) {
    $relativePath = Get-RelativePath `
        -BasePath $root `
        -TargetPath $file.FullName

    # Normalize paths in the transport format.
    $relativePath = $relativePath.Replace("\", "/")

    [void]$builder.AppendLine(
        "===== FILE: $relativePath ====="
    )

    $content = Get-Content `
        -Path $file.FullName `
        -Raw `
        -Encoding UTF8

    [void]$builder.Append($content)

    if (-not $content.EndsWith("`n")) {
        [void]$builder.AppendLine()
    }

    [void]$builder.AppendLine(
        "===== END FILE ====="
    )
}

[System.IO.File]::WriteAllText(
    $outputPath,
    $builder.ToString(),
    (New-Object System.Text.UTF8Encoding($false))
)

Write-Host ""
Write-Host "Source export completed." -ForegroundColor Green
Write-Host "PowerShell : $($PSVersionTable.PSVersion)"
Write-Host "Files      : $($files.Count)"
Write-Host "Output     : $outputPath"
Write-Host ""