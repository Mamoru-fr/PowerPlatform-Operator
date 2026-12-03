#!/usr/bin/env bash
#
# workspace-cache-regression.sh — macOS/Linux version of workspace-cache-regression.ps1
#
# Etag-first cache design (decision Alexis): metadata-only fetch first,
# heavy clientdata download only for new or changed flows. The regression
# proves the invariant: a cached flow never costs a heavy fetch.
# Requires an explicit SOLUTION_ID and live auth.
#
set -euo pipefail
cd "$(dirname "$0")/.."

SOLUTION_ID=$(node --import tsx --input-type=module --eval '
    import { getRequiredEnvironmentValue } from "./src/lib/core/environment.ts";
    import { parseSolutionId } from "./src/lib/core/identifiers.ts";
    try {
        console.log(parseSolutionId(getRequiredEnvironmentValue("SOLUTION_ID")));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
') || exit 2
export SOLUTION_ID

printf '\n=== Workspace etag-first cache (live) ===\n'
npm run regression:workspace-cache
printf 'PASS: Workspace etag-first cache\n'
