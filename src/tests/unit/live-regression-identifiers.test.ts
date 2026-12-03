import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const offline = vi.hoisted(() => ({
    allPages: vi.fn(async () => []),
    getFlow: vi.fn(),
    pullFlow: vi.fn(async () => { throw new Error("Offline boundary"); }),
    pushFlow: vi.fn(),
    undoPush: vi.fn(),
    verifyFlow: vi.fn(),
}));

vi.mock("../../lib/core/environment.js", () => ({
    getOptionalEnvironmentValue: (name: string) => process.env[name]?.trim() || undefined,
    getRequiredEnvironmentValue: (name: string) => {
        const value = process.env[name]?.trim();
        if (!value) throw new Error(`Missing ${name}.`);
        return value;
    },
    requireEnvironmentConfirmation: (name: string, expected = "YES") => {
        if (process.env[name] !== expected) throw new Error(`Set ${name}=${expected}.`);
    },
}));
vi.mock("../../lib/dataverse/paging.js", () => ({ allPages: offline.allPages }));
vi.mock("../../lib/flows/repository.js", () => ({ getFlow: offline.getFlow }));
vi.mock("../../lib/ir/importer.js", () => ({ importFlowToIR: vi.fn() }));
vi.mock("../../lib/flows/code-first.js", () => ({
    pullFlow: offline.pullFlow,
    pushFlow: offline.pushFlow,
    undoPush: offline.undoPush,
    verifyFlow: offline.verifyFlow,
}));

const fakeId = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
const initialExitCode = process.exitCode;

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.exitCode = undefined;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CONFIRM_WRITE", "YES");
});

describe("code-first explicit WRITE confirmation (offline)", () => {
    it.each([undefined, "", "NO", "yes"])("rejects confirmation %s before any live access", async (confirmation) => {
        vi.stubEnv("TEST_FLOW_ID", fakeId);
        vi.stubEnv("CONFIRM_WRITE", confirmation);
        await import("../../lib/flows/code-first-regression.js");
        await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith("Set CONFIRM_WRITE=YES."));
        expect(offline.pullFlow).not.toHaveBeenCalled();
        expect(offline.pushFlow).not.toHaveBeenCalled();
        expect(offline.undoPush).not.toHaveBeenCalled();
        expect(offline.verifyFlow).not.toHaveBeenCalled();
        expect(process.exitCode).toBe(1);
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    process.exitCode = initialExitCode;
});

describe.each([
    { name: "SOLUTION_ID", load: () => import("../../lib/workspace/live-solution-regression.js"), firstCall: offline.allPages },
    { name: "TEST_FLOW_ID", load: () => import("../../lib/flows/code-first-regression.js"), firstCall: offline.pullFlow },
])("live preflight $name (offline boundaries)", ({ name, load, firstCall }) => {
    it.each([undefined, "", "  ", "not-a-guid"])("rejects an absent or invalid identifier before live access: %s", async (value) => {
        vi.stubEnv(name, value);
        await load();
        await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
        expect(firstCall).not.toHaveBeenCalled();
        expect(offline.getFlow).not.toHaveBeenCalled();
        expect(offline.pushFlow).not.toHaveBeenCalled();
        expect(offline.undoPush).not.toHaveBeenCalled();
        expect(offline.verifyFlow).not.toHaveBeenCalled();
        expect(process.exitCode).toBe(1);
        const expected = name === "SOLUTION_ID"
            ? `FAIL: ${value?.trim() ? "Invalid" : "Missing"} SOLUTION_ID.`
            : value?.trim() ? expect.stringContaining("Invalid GUID") : `Missing ${name}.`;
        expect(console.error).toHaveBeenCalledWith(expected);
        if (name === "SOLUTION_ID" && value?.trim()) {
            expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining(value));
        }
    });

    it("normalizes and forwards an explicitly configured fictional identifier", async () => {
        vi.stubEnv(name, ` ${fakeId} `);
        await load();
        await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
        expect(firstCall).toHaveBeenCalledWith(
            name === "SOLUTION_ID"
                ? expect.stringContaining(`_solutionid_value eq ${fakeId.toLowerCase()}`)
                : fakeId.toLowerCase(),
        );
        expect(offline.pushFlow).not.toHaveBeenCalled();
    });
});

describe("regression configuration wiring", () => {
    it.each([
        "src/lib/workspace/live-solution-regression.ts",
        "src/lib/flows/code-first-regression.ts",
        "scripts/regression-runner.sh",
        "scripts/regression-runner.ps1",
        "scripts/workspace-cache-regression.sh",
        "scripts/workspace-cache-regression.ps1",
        ".github/workflows/live.yml",
    ])("has no embedded GUID in %s", (path) => {
        expect(readFileSync(path, "utf8")).not.toMatch(
            /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
        );
    });

    it("receives both functional identifiers exclusively through symbolic secrets", () => {
        const workflow = readFileSync(".github/workflows/live.yml", "utf8");
        expect(workflow).toContain("SOLUTION_ID: ${{ secrets.SOLUTION_ID }}");
        expect(workflow).toContain("TEST_FLOW_ID: ${{ secrets.TEST_FLOW_ID }}");
    });

    it("validates both identifiers with existing helpers before authentication in CI", () => {
        const workflow = readFileSync(".github/workflows/live.yml", "utf8");
        expect(workflow).toContain('parseSolutionId(getRequiredEnvironmentValue("SOLUTION_ID"))');
        expect(workflow).toContain('parseFlowId(getRequiredEnvironmentValue("TEST_FLOW_ID"))');
        expect(workflow.indexOf("name: Validate functional identifiers")).toBeLessThan(
            workflow.indexOf("name: whoami"),
        );
    });

    it("suppresses identity output while preserving a failing credential check", () => {
        const workflow = parse(readFileSync(".github/workflows/live.yml", "utf8")) as {
            jobs: { live: { steps: Array<{ name?: string; run?: string }> } };
        };
        const step = workflow.jobs.live.steps.find((item) => item.name === "whoami (credential proof)");
        expect(step?.run).toMatch(/npm run whoami\s*>\s*\/dev\/null\s+2>&1/);
        expect(step?.run).toContain("exit 1");
    });

    it("fails closed when the unavailable code-first loop is requested", () => {
        const workflow = parse(readFileSync(".github/workflows/live.yml", "utf8")) as {
            jobs: { live: { steps: Array<{ name?: string; if?: string; run?: string }> } };
        };
        const steps = workflow.jobs.live.steps;
        const guardIndex = steps.findIndex((item) => item.name === "Block unsafe code-first request");
        const guard = steps[guardIndex];
        expect(guard?.if).toBe("${{ inputs.confirm != 'no' }}");
        expect(guard?.run).toContain("exit 1");
        expect(guardIndex).toBeGreaterThan(-1);
        expect(guardIndex).toBeLessThan(steps.findIndex((item) => item.name === "whoami (credential proof)"));
        expect(steps.some((item) => item.run?.includes("npm run regression:code-first"))).toBe(false);
    });
});
