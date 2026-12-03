import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const fakeId = "00000000-0000-4000-8000-000000000003";
const secondId = "00000000-0000-4000-8000-000000000006";
function runShell(script: string, solutionId: string, flowId: string, args: string[] = []) {
    return runIsolated(script, { SOLUTION_ID: solutionId, TEST_FLOW_ID: flowId }, args);
}

function runIsolated(script: string, env: Record<string, string | undefined>, args: string[] = [], inspectRunner = false) {
    const root = join(process.cwd(), `.test-live-regression-${randomUUID()}`);
    try {
        mkdirSync(join(root, "scripts"), { recursive: true });
        mkdirSync(join(root, "src/lib/core"), { recursive: true });
        mkdirSync(join(root, "examples"), { recursive: true });
        writeFileSync(join(root, "examples/compiler-hello.json"), "{}");
        copyFileSync(script, join(root, script));
        for (const file of ["environment.ts", "identifiers.ts", "output-directory.ts"]) {
            copyFileSync(`src/lib/core/${file}`, join(root, "src/lib/core", file));
        }
        copyFileSync("src/lib/core/regression-baseline-cli.ts", join(root, "src/lib/core/regression-baseline-cli.ts"));
        writeFileSync(join(root, ".env"), `SOLUTION_ID=${fakeId}\nTEST_FLOW_ID=${secondId}\nCONFIRM_WRITE=YES\n`);
        const isolatedHarness = `
    npm() {
        printf 'OFFLINE_NPM %s %s\\n' "$*" "$SOLUTION_ID"
        printf '%s %s\\n' "\${FLOW_ID-}" "$SOLUTION_ID" >> "$PWD/runner-ids"
    }
    export -f npm
    exec bash "$@"
    `;
        const result = spawnSync("bash", ["-c", isolatedHarness, "offline-test", join(root, script), ...args], {
            cwd: root,
            encoding: "utf8",
            env: { PATH: process.env.PATH, HOME: root, ...env },
        });
        return { ...result, runnerIds: inspectRunner && existsSync(join(root, "runner-ids")) ? readFileSync(join(root, "runner-ids"), "utf8").trim().split("\n") : [] };
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
}

describe.skipIf(process.platform === "win32")("offline live wrapper preflight", () => {
    it.each(["", " ", "not-a-guid"])("rejects an invalid solution before npm or report creation: %s", (value) => {
        for (const script of ["scripts/regression-runner.sh", "scripts/workspace-cache-regression.sh"]) {
            const result = runShell(script, value, fakeId);
            expect(result.status).toBe(2);
            expect(result.stderr).toContain(value.trim() ? (script.includes("regression-runner") ? "Invalid SOLUTION_ID" : "Invalid GUID") : "Missing SOLUTION_ID");
            if (value.trim() && script.includes("regression-runner")) expect(result.stderr).not.toContain(value);
            expect(result.stdout).toBe("");
        }
    });

    describe.skipIf(process.platform === "win32")("isolated .env wrapper preflight", () => {
        it("loads the solution from an isolated .env before invoking mocked npm", () => {
            const result = runIsolated("scripts/workspace-cache-regression.sh", {});
            expect(result.status).toBe(0);
            expect(result.stdout).toContain(`OFFLINE_NPM run regression:workspace-cache ${fakeId}\n`);
        });

        it("uses the flow from .env while rejecting an invalid process solution before effects", () => {
            const result = runIsolated("scripts/regression-runner.sh", { SOLUTION_ID: "invalid" });
            expect(result.status).toBe(2);
            expect(result.stderr).toContain("Invalid SOLUTION_ID");
            expect(result.stderr).not.toContain("invalid");
            expect(result.stdout).toBe("");
        });

        it("resolves both identifiers from the isolated .env before runner effects", () => {
            const result = runIsolated("scripts/regression-runner.sh", {}, [], true);
            expect(result.runnerIds.length).toBe(9);
            expect(result.runnerIds.every((line) => line === `${secondId} ${fakeId}`)).toBe(true);
        });

        it("gives runner arguments priority over process variables and .env", () => {
            const result = runIsolated(
                "scripts/regression-runner.sh",
                { TEST_FLOW_ID: fakeId, SOLUTION_ID: secondId },
                ["--flow-id", secondId.toUpperCase(), "--solution-id", fakeId],
                true,
            );
            expect(result.runnerIds.length).toBe(9);
            expect(result.runnerIds.every((line) => line === `${secondId} ${fakeId}`)).toBe(true);
        });

        it("uses process variables over .env, including explicitly empty values", () => {
            const result = runIsolated("scripts/workspace-cache-regression.sh", { SOLUTION_ID: "" });
            expect(result.status).toBe(2);
            expect(result.stderr).toContain("Missing SOLUTION_ID");
            expect(result.stdout).toBe("");
        });

        it("uses runner arguments over process variables and .env before effects", () => {
            const result = runIsolated("scripts/regression-runner.sh", { TEST_FLOW_ID: fakeId }, ["--flow-id", "invalid"]);
            expect(result.status).toBe(2);
            expect(result.stderr).toContain("Invalid TEST_FLOW_ID");
            expect(result.stderr).not.toContain("invalid");
            expect(result.stdout).toBe("");
        });
    });

    it.each(["", " ", "not-a-guid"])("rejects an invalid test flow before report creation: %s", (value) => {
        const result = runShell("scripts/regression-runner.sh", fakeId, value);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain(value.trim() ? "Invalid TEST_FLOW_ID" : "Missing TEST_FLOW_ID");
        if (value.trim()) expect(result.stderr).not.toContain(value);
        expect(result.stdout).toBe("");
    });

    it("validates explicit runner overrides rather than ignoring them", () => {
        const result = runShell("scripts/regression-runner.sh", fakeId, fakeId, ["--flow-id", "invalid"]);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain("Invalid TEST_FLOW_ID");
        expect(result.stderr).not.toContain("invalid");
        expect(result.stdout).toBe("");
    });

    it("normalizes the explicit cache solution and forwards it to mocked npm", () => {
        const result = runShell("scripts/workspace-cache-regression.sh", ` ${fakeId} `, "");
        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`OFFLINE_NPM run regression:workspace-cache ${fakeId}\n`);
    });
});

describe("PowerShell wrapper preflight wiring", () => {
    it("validates runner parameters before creating any reports", () => {
        const script = readFileSync("scripts/regression-runner.ps1", "utf8");
        expect(script).toContain("[string]$FlowId = $env:TEST_FLOW_ID");
        expect(script).toContain("[string]$SolutionId = $env:SOLUTION_ID");
        expect(script).toContain('$PSBoundParameters.ContainsKey("FlowId")');
        expect(script).toContain('$PSBoundParameters.ContainsKey("SolutionId")');
        expect(script).toContain("[string]::IsNullOrWhiteSpace($FlowId)");
        expect(script).toContain("[string]::IsNullOrWhiteSpace($SolutionId)");
        for (const message of ["Missing TEST_FLOW_ID", "Invalid TEST_FLOW_ID", "Missing SOLUTION_ID", "Invalid SOLUTION_ID"]) {
            expect(script.indexOf(message)).toBeGreaterThan(-1);
            expect(script.indexOf(message)).toBeLessThan(script.indexOf("New-Item"));
        }
    });

    it("validates the cache solution before invoking npm", () => {
        const script = readFileSync("scripts/workspace-cache-regression.ps1", "utf8");
        expect(script).toContain('parseSolutionId(getRequiredEnvironmentValue("SOLUTION_ID"))');
        expect(script.indexOf('throw "Invalid SOLUTION_ID.')).toBeLessThan(script.indexOf("& npm.cmd"));
    });
});
