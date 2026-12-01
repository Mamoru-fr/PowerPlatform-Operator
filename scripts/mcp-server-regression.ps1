# M (Phase MCP) — filet du serveur MCP (offline, spawn stdio JSON-RPC).
$ErrorActionPreference = "Stop"
$repoDir = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
Set-Location $repoDir
& npx tsx src/lib/mcp/server-regression.ts
if ($LASTEXITCODE -ne 0) {
    throw "MCP server regression failed."
}
