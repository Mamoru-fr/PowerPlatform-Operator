#!/bin/bash
# M (Phase MCP) — filet du serveur MCP (offline, spawn stdio JSON-RPC).
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
cd "$REPO_DIR"
exec npx tsx src/lib/mcp/server-regression.ts
