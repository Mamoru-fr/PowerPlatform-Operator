#!/usr/bin/env bash
#
# regression-all.sh — macOS/Linux version of regression-all.ps1
#
# Runs the maintainability gate, then every regression suite script.
#
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

printf '\n=== Maintainability gate ===\n'
npm run maintainability:check

SUITES=(
    "identity-regression.sh"
    "ci-credential-regression.sh"
    "error-catalog-regression.sh"
    "fixtures-sweep-regression.sh"
    "artifact-security-regression.sh"
    "manual-trigger-regression.sh"
    "patcher-regression.sh"
    "fields-regression.sh"
    "live-solution-regression.sh"
    "expression-legacy-regression.sh"
    "code-first-regression.sh"
    "flow-category-regression.sh"
    "regression-runner.sh"
    "workspace-cache-regression.sh"
    "dataverse-regression.sh"
    "condition-regression.sh"
    "condition-main-regression.sh"
    "scope-main-regression.sh"
    "foreach-main-regression.sh"
    "foreach-context-regression.sh"
    "modern-designer-regression.sh"
    "container-registry-regression.sh"
    "switch-regression.sh"
    "until-regression.sh"
    "hold-safety-regression.sh"
    "matrix-regression.sh"
    "snapshot-derive-regression.sh"
    "mcp-server-regression.sh"
)

for suite in "${SUITES[@]}"; do
    "$SCRIPT_DIR/$suite"
done

VERSION=$(node -p \
    "JSON.parse(require('fs').readFileSync('package.json','utf8')).version")

printf '\nALL %s REGRESSION SUITES PASSED.\n' "$VERSION"
