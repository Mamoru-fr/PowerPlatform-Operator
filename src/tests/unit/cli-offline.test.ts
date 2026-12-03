import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    readFile: vi.fn(),
    listResource: vi.fn(),
    validateIR: vi.fn(),
    inspectImpact: vi.fn(),
    scaffold: vi.fn(),
    saveExecution: vi.fn(),
}));

vi.mock("node:fs/promises", async (importOriginal) => ({
    ...await importOriginal<typeof import("node:fs/promises")>(),
    readFile: mocks.readFile,
}));
vi.mock("../../lib/core/environment.js", () => ({
    getOptionalEnvironmentValue: (name: string) => process.env[name]?.trim() || undefined,
    getRequiredEnvironmentValue: (name: string) => {
        const value = process.env[name]?.trim();
        if (!value) throw new Error(`Missing ${name}.`);
        return value;
    },
    requireEnvironmentConfirmation: vi.fn(),
}));
vi.mock("../../lib/resources.js", () => ({
    inspectSolution: vi.fn(),
    listResource: mocks.listResource,
    searchAll: vi.fn(),
}));
vi.mock("../../lib/ir/validator.js", () => ({ validateIR: mocks.validateIR }));
vi.mock("../../lib/workspace/impact.js", () => ({ inspectImpact: mocks.inspectImpact }));
vi.mock("../../lib/core/output.js", () => ({ saveExecution: mocks.saveExecution }));
vi.mock("../../cli/actions/connector-scaffold.js", () => ({ handleConnectorScaffoldCommand: mocks.scaffold }));

describe("offline CLI dispatch", () => {
    let originalArgv: string[];
    let originalExitCode: typeof process.exitCode;

    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        mocks.scaffold.mockResolvedValue(false);
        originalArgv = process.argv;
        originalExitCode = process.exitCode;
        process.exitCode = undefined;
        vi.stubEnv("DATAVERSE_URL", undefined);
        vi.stubEnv("SOLUTION_ID", "test-solution");
        vi.stubEnv("RESOURCE_ID", "test-resource");
        vi.stubEnv("RESOURCE_NAME", undefined);
        vi.stubEnv("RESOURCE_TYPE", undefined);
        vi.stubEnv("IR_FILE", "test-ir.json");
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "table").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network access"); }));
    });

    afterEach(() => {
        process.argv = originalArgv;
        process.exitCode = originalExitCode;
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it.each([undefined, "  "])("lists bricks with URL %s", async (url) => {
        process.argv = ["node", "cli", "brick", "list"];
        vi.stubEnv("DATAVERSE_URL", url);
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(console.table).toHaveBeenCalled());
        expect(console.log).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("displays the configured environment for a local command", async () => {
        process.argv = ["node", "cli", "brick", "list"];
        vi.stubEnv("DATAVERSE_URL", " https://example.invalid/ ");
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(console.table).toHaveBeenCalled());
        expect(console.log).toHaveBeenCalledWith("Environment: https://example.invalid");
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("validates a local IR without a Dataverse URL", async () => {
        process.argv = ["node", "cli", "ir", "validate"];
        mocks.readFile.mockResolvedValue('{"id":"local"}');
        mocks.validateIR.mockReturnValue({ valid: true });
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(mocks.validateIR).toHaveBeenCalledWith({ id: "local" }));
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("dispatches local connector scaffolding without a Dataverse URL", async () => {
        process.argv = ["node", "cli", "connector", "scaffold"];
        mocks.scaffold.mockResolvedValue(true);
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(mocks.scaffold).toHaveBeenCalledWith("scaffold"));
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it.each([undefined, "  "])("reads local impact with URL %s", async (url) => {
        vi.stubEnv("DATAVERSE_URL", url);
        const index = { nodes: [], impactEdges: [] };
        mocks.readFile.mockResolvedValue(JSON.stringify(index));
        mocks.inspectImpact.mockReturnValue({ found: false });
        await import("../../lib/workspace/impact-cli.js");
        await vi.waitFor(() => expect(mocks.inspectImpact).toHaveBeenCalledWith(index, "test-resource", undefined));
        expect(mocks.readFile).toHaveBeenCalledWith(expect.stringMatching(/workspace-index\/test-solution\/index\.json$/), "utf8");
        expect(console.log).not.toHaveBeenCalledWith(expect.stringMatching(/^Environment:/));
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("displays the configured environment for local impact", async () => {
        vi.stubEnv("DATAVERSE_URL", " https://example.invalid/ ");
        mocks.readFile.mockResolvedValue('{"nodes":[],"impactEdges":[]}');
        mocks.inspectImpact.mockReturnValue({ found: false });
        await import("../../lib/workspace/impact-cli.js");
        await vi.waitFor(() => expect(mocks.inspectImpact).toHaveBeenCalled());
        expect(console.log).toHaveBeenCalledWith("Environment: https://example.invalid");
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("rejects an impact query without a resource identifier", async () => {
        vi.stubEnv("RESOURCE_ID", undefined);
        await import("../../lib/workspace/impact-cli.js");
        await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith("Missing RESOURCE_ID or RESOURCE_NAME."));
        expect(process.exitCode).toBe(1);
        expect(mocks.readFile).not.toHaveBeenCalled();
    });

    it.each([undefined, "  "])("rejects a live command with URL %s before accessing the network", async (url) => {
        process.argv = ["node", "cli", "flow", "list"];
        vi.stubEnv("DATAVERSE_URL", url);
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith("Missing DATAVERSE_URL."));
        expect(process.exitCode).toBe(1);
        expect(mocks.listResource).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("continues dispatching live commands when a URL is configured", async () => {
        process.argv = ["node", "cli", "flow", "list"];
        vi.stubEnv("DATAVERSE_URL", "https://example.invalid/");
        mocks.listResource.mockResolvedValue([]);
        mocks.saveExecution.mockResolvedValue("mock-output");
        await import("../../cli/index.js");
        await vi.waitFor(() => expect(mocks.saveExecution).toHaveBeenCalledWith("flow-list", [], {
            environment: "https://example.invalid",
        }));
        expect(console.log).toHaveBeenCalledWith("Environment: https://example.invalid");
        expect(console.error).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });
});
