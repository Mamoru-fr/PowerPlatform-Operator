import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OperatorIR } from "../../lib/ir/model.js";

const offline = vi.hoisted(() => ({
    solutionId: "00000000-0000-4000-8000-000000000003" as string | undefined,
    allPages: vi.fn<() => Promise<{ objectid: string }[]>>(),
    getFlow: vi.fn(async (id: string) => ({
        body: { workflowid: id, name: id, clientdata: "{}" },
    })),
    importFlowToIR: vi.fn<(id: string, name: string, clientdata: string) => OperatorIR>(),
}));

vi.mock("../../lib/core/environment.js", () => ({
    getOptionalEnvironmentValue: () => offline.solutionId,
}));
vi.mock("../../lib/dataverse/paging.js", () => ({ allPages: offline.allPages }));
vi.mock("../../lib/flows/repository.js", () => ({ getFlow: offline.getFlow }));
vi.mock("../../lib/ir/importer.js", () => ({ importFlowToIR: offline.importFlowToIR }));

const initialExitCode = process.exitCode;
const flowIds = (count: number): string[] =>
    Array.from({ length: count }, (_, index) => `offline-flow-${index + 1}`);
const cleanIR = (id: string): OperatorIR => ({
    version: 1,
    kind: "workflow",
    metadata: { sourceId: id, name: id },
    nodes: [],
    edges: [],
    warnings: [],
    risk: "LOW",
});

beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    process.exitCode = undefined;
    offline.solutionId = "00000000-0000-4000-8000-000000000003";
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    offline.getFlow.mockImplementation(async (id) => ({
        body: { workflowid: id, name: id, clientdata: "{}" },
    }));
    offline.importFlowToIR.mockImplementation(cleanIR);
});

afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = initialExitCode;
});

async function runOffline(count: number): Promise<void> {
    offline.allPages.mockResolvedValue(flowIds(count).map((objectid) => ({ objectid })));
    await import("../../lib/workspace/live-solution-regression.js");
    await vi.waitFor(() => {
        expect(
            process.exitCode === 1 ||
            vi.mocked(console.log).mock.calls.some(([message]) => String(message).startsWith("PASS:")),
        ).toBe(true);
    });
}

function expectAllExamined(count: number): void {
    const ids = flowIds(count);
    expect(offline.getFlow.mock.calls.map(([id]) => id)).toEqual(ids);
    expect(offline.importFlowToIR.mock.calls.map(([id]) => id)).toEqual(ids);
}

describe("live solution historical minimum (offline mocks only)", () => {
    it("explicitly rejects 45 flows before fetching, without a fictitious total", async () => {
        await runOffline(45);
        expect(process.exitCode).toBe(1);
        expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/at least 46.*found 45/));
        expect(offline.getFlow).not.toHaveBeenCalled();
        expect(offline.importFlowToIR).not.toHaveBeenCalled();
        expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining("46/46"));
    });

    it.each([46, 47, 53])("imports and examines every one of %i flows with an accurate success total", async (count) => {
        await runOffline(count);
        expect(process.exitCode).toBeUndefined();
        expect(console.error).not.toHaveBeenCalled();
        expectAllExamined(count);
        expect(console.log).toHaveBeenCalledWith(`Flows imported: ${count}/${count}`);
        expect(console.log).toHaveBeenCalledWith(
            expect.stringMatching(new RegExp(`^PASS:.*${count}/${count} flows`)),
        );
        if (count !== 46) {
            expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining("46/46"));
        }
    });

    it("rejects an import failure in the additional flow", async () => {
        offline.importFlowToIR.mockImplementation((id) => {
            if (id === "offline-flow-47") throw new Error("Additional flow import failed");
            return cleanIR(id);
        });
        await runOffline(47);
        expectAllExamined(47);
        expect(process.exitCode).toBe(1);
        expect(console.error).toHaveBeenCalledWith(
            expect.stringContaining("every flow must import without error, got 1 (details suppressed for confidentiality)"),
        );
        expect(console.log).toHaveBeenCalledWith("Flows imported: 46/47");
        expect(console.log).not.toHaveBeenCalledWith(expect.stringMatching(/^PASS:/));
    });

    it("does not expose flow identifiers or error details when a flow fetch fails", async () => {
        offline.getFlow.mockImplementation(async (id) => {
            if (id === "offline-flow-47") throw new Error("private diagnostic detail");
            return { body: { workflowid: id, name: id, clientdata: "{}" } };
        });
        await runOffline(47);
        expect(process.exitCode).toBe(1);
        const output = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(output).toContain("every flow must import without error, got 1");
        expect(output).not.toContain("offline-flow-47");
        expect(output).not.toContain("private diagnostic detail");
    });

    it("does not expose error details when listing the solution fails", async () => {
        offline.allPages.mockRejectedValue(new Error("private listing detail"));
        await import("../../lib/workspace/live-solution-regression.js");
        await vi.waitFor(() => expect(process.exitCode).toBe(1));
        const output = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(output).not.toContain("private listing detail");
        expect(output).toContain("solution");
    });

    it.each([
        { value: undefined, expected: "Missing SOLUTION_ID" },
        { value: "private-invalid-id", expected: "Invalid SOLUTION_ID" },
    ])("rejects missing or invalid solution identifiers without exposing them", async ({ value, expected }) => {
        offline.solutionId = value;
        await import("../../lib/workspace/live-solution-regression.js");
        await vi.waitFor(() => expect(process.exitCode).toBe(1));
        const output = JSON.stringify(vi.mocked(console.error).mock.calls);
        expect(output).toContain(expected);
        expect(output).not.toContain("private-invalid-id");
        expect(offline.allPages).not.toHaveBeenCalled();
    });

    it("does not print untrusted opaque type names", async () => {
        offline.importFlowToIR.mockImplementation((id) => {
            const ir = cleanIR(id);
            if (id === "offline-flow-47") {
                ir.nodes.push({
                    id: "additional-action",
                    brick: "unknown",
                    label: "unknown",
                    support: "opaque",
                    risk: "HIGH",
                    config: { powerAutomateType: "private-opaque-type" },
                });
            }
            return ir;
        });
        await runOffline(47);
        expect(process.exitCode).toBe(1);
        expect(console.log).toHaveBeenCalledWith("Opaque nodes: 1");
        expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("private-opaque-type");
    });

    it.each(["Response", "Workflow", "UnknownAction"])("rejects opaque %s in the additional flow", async (type) => {
        offline.importFlowToIR.mockImplementation((id) => {
            const ir = cleanIR(id);
            if (id === "offline-flow-47") {
                ir.nodes.push({
                    id: "additional-action",
                    brick: type,
                    label: type,
                    support: "opaque",
                    risk: "HIGH",
                    config: { powerAutomateType: type },
                });
            }
            return ir;
        });
        await runOffline(47);
        expectAllExamined(47);
        expect(process.exitCode).toBe(1);
        expect(console.log).toHaveBeenCalledWith("Opaque nodes: 1");
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining(
            type === "UnknownAction"
                ? "no opaque node may remain (100 % coverage, D8), found 1"
                : `no opaque ${type} may remain (${type === "Response" ? "A3" : "A4"}), found 1`,
        ));
        expect(console.log).not.toHaveBeenCalledWith(expect.stringMatching(/^PASS:/));
    });
});
