import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Artifact = "zip" | "metadata";
function artifact(path: string): Artifact {
    return path.endsWith(".recovery.json") ? "metadata" : "zip";
}

const mocks = vi.hoisted(() => ({
    outputDir: `./.solution-export-failure-test-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    dv: vi.fn(),
    failWrite: "" as "" | Artifact,
    failUnlink: "" as "" | Artifact,
    failStat: "" as "" | Artifact,
    failClose: [] as Artifact[],
    closed: [] as Artifact[],
    marker: "SYNTHETIC_SECRET_FROM_FILESYSTEM_ERROR",
}));

vi.mock("../../lib/core/config.js", () => ({ config: { outputDir: mocks.outputDir } }));
vi.mock("../../lib/dataverse/client.js", () => ({ dv: mocks.dv }));
vi.mock("node:fs/promises", async (importOriginal) => {
    const actual = await importOriginal<typeof import("node:fs/promises")>();
    return {
        ...actual,
        async open(path: string, flags: string, mode: number) {
            const file = await actual.open(path, flags, mode);
            const kind = artifact(path);
            return new Proxy(file, {
                get(target, prop) {
                    if (prop === "writeFile" && mocks.failWrite === kind) {
                        return async () => { throw new Error(mocks.marker); };
                    }
                    if (prop === "stat" && mocks.failStat === kind) {
                        return async () => { throw new Error(mocks.marker); };
                    }
                    if (prop === "close") {
                        return async () => {
                            mocks.closed.push(kind);
                            await target.close();
                            if (mocks.failClose.includes(kind)) throw new Error(mocks.marker);
                        };
                    }
                    const value: unknown = Reflect.get(target, prop, target);
                    return typeof value === "function" ? value.bind(target) : value;
                },
            });
        },
        async unlink(path: string) {
            if (mocks.failUnlink === artifact(path)) throw new Error(mocks.marker);
            return actual.unlink(path);
        },
    };
});

import { solutionExportCommand } from "../../application/controllers/solutions.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import { solutionZip } from "./solution-zip-fixture.js";

const registry = new CommandRegistry();
registry.register(solutionExportCommand);
const context: ApplicationContext = {
    auth: { tokenProvider: { async getToken() { throw new Error("offline"); }, clearMemoryCache() {} } },
};
const zip = solutionZip();
const options = { context, registry, confirmedWrite: true, confirmedCritical: true };
const request = () => ({ solutionName: "Example", managed: false, fileName: `${randomUUID()}.zip` });

beforeEach(() => {
    mocks.dv.mockReset().mockResolvedValue({ status: 200, body: { ExportSolutionFile: zip.toString("base64") } });
    mocks.failWrite = "";
    mocks.failUnlink = "";
    mocks.failStat = "";
    mocks.failClose = [];
    mocks.closed = [];
});
afterAll(async () => { await rm(mocks.outputDir, { recursive: true, force: true }); });

describe("solution.export artifact failures (offline)", () => {
    it("preserves the write failure and reports a failed cleanup without leaking errors", async () => {
        mocks.failWrite = "metadata";
        mocks.failUnlink = "zip";
        const input = request();
        const result = await runCommand("solution.export", input, options);
        expect(result.ok).toBe(false);
        if (result.ok) throw new Error("expected failure");
        expect(result.code).toBe("SOLUTION_EXPORT_WRITE_FAILED");
        expect(result.details).toMatchObject({ cleanupFailed: ["zip"], closeFailed: [] });
        expect(mocks.closed).toEqual(["zip", "metadata"]);
        expect(JSON.stringify(result)).not.toContain(mocks.marker);
        expect(JSON.stringify(result)).not.toContain(zip.toString("base64"));
        expect(await readFile(resolve(mocks.outputDir, "exports", input.fileName))).toEqual(zip);
    });

    it("reports cleanup verification errors and close failures together with the original write failure", async () => {
        mocks.failWrite = "metadata";
        mocks.failStat = "zip";
        mocks.failClose = ["zip", "metadata"];
        const result = await runCommand("solution.export", request(), options);
        expect(result.ok).toBe(false);
        if (result.ok) throw new Error("expected failure");
        expect(result.code).toBe("SOLUTION_EXPORT_WRITE_FAILED");
        expect(result.details).toMatchObject({ cleanupFailed: ["zip"], closeFailed: ["zip", "metadata"] });
        expect(mocks.closed).toEqual(["zip", "metadata"]);
        expect(JSON.stringify(result)).not.toContain(mocks.marker);
    });

    it("does not claim success when a close fails after both writes", async () => {
        mocks.failClose = ["zip"];
        const input = request();
        const result = await runCommand("solution.export", input, options);
        expect(result.ok).toBe(false);
        if (result.ok) throw new Error("expected failure");
        expect(result.code).toBe("SOLUTION_EXPORT_CLOSE_FAILED");
        expect(result.details).toMatchObject({ closeFailed: ["zip"] });
        expect(mocks.closed).toEqual(["zip", "metadata"]);
        expect(JSON.stringify(result)).not.toContain(mocks.marker);
        expect(JSON.stringify(result)).not.toContain(zip.toString("base64"));
        expect(await readFile(resolve(mocks.outputDir, "exports", input.fileName))).toEqual(zip);
    });
});
