import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { solutionZip } from "./solution-zip-fixture.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { ApplicationContext } from "../../application/context.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";

const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: dvMock }));

import { solutionImportCommand } from "../../application/controllers/solutions.js";

const importJobId = "00000000-0000-4000-8000-000000000001";
const asyncOperationId = "00000000-0000-4000-8000-000000000002";
const provider = { async getToken(): Promise<never> { throw new Error("offline"); }, clearMemoryCache() {} };
const context: ApplicationContext = { auth: { tokenProvider: provider } };
const registry = new CommandRegistry();
registry.register(solutionImportCommand);
const flags = { context, registry, confirmedWrite: true, confirmedCritical: true };
let dir: string;
let zipfile: string;

beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "operator-import-test-"));
    zipfile = join(dir, "solution.zip");
    await writeFile(zipfile, solutionZip());
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });
beforeEach(() => {
    dvMock.mockReset().mockResolvedValue({ status: 200, body: { AsyncOperationId: asyncOperationId } });
});

describe("solution.import", () => {
    it("is registered with critical confirmation", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        expect(getCommandRegistry().list().find(command => command.id === "solution.import")?.effect).toBe("CRITICAL");
    });

    it("requires both confirmations before accessing Dataverse", async () => {
        for (const confirmations of [{}, { confirmedWrite: true }, { confirmedCritical: true }]) {
            const result = await runCommand("solution.import", { zipfile, importJobId }, { context, registry, ...confirmations });
            expect(result.ok).toBe(false);
        }
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("submits a validated ZIP with the delegated provider and reports acceptance, not success", async () => {
        const result = await runCommand<unknown, { importJobId: string; asyncOperationId: string; state: string; warning: string }>(
            "solution.import", { zipfile, importJobId }, flags,
        );
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("Expected accepted import.");
        expect(result.data).toMatchObject({ importJobId, asyncOperationId, state: "accepted" });
        expect(result.data.warning).toMatch(/flows.*activat/i);
        expect(dvMock).toHaveBeenCalledOnce();
        const [path, init, options] = dvMock.mock.calls[0];
        expect(path).toBe("ImportSolutionAsync");
        expect(JSON.parse(init.body)).toEqual({
            CustomizationFile: solutionZip().toString("base64"),
            ImportJobId: importJobId,
            OverwriteUnmanagedCustomizations: false,
            PublishWorkflows: false,
        });
        expect(options.tokenProvider).toBe(provider);
        expect(JSON.stringify(result)).not.toContain(solutionZip().toString("base64"));
    });

    it.each([
        { zipfile: "", importJobId },
        { zipfile, importJobId: "invalid" },
        { zipfile, importJobId: "00000000-0000-0000-0000-000000000000" },
    ])("rejects malformed inputs before any request", async input => {
        expect((await runCommand("solution.import", input, flags)).ok).toBe(false);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("rejects corrupt ZIPs and symlink inputs before any request", async () => {
        const broken = join(dir, "broken.zip");
        const link = join(dir, "link.zip");
        await writeFile(broken, "not a ZIP");
        await symlink(zipfile, link);
        for (const input of [broken, link]) {
            expect((await runCommand("solution.import", { zipfile: input, importJobId }, flags)).ok).toBe(false);
        }
        expect(dvMock).not.toHaveBeenCalled();
    });

    it.each([new Error("private network error"), new OperatorError("DATAVERSE_HTTP_500", "private server error")])(
        "reports uncertain submission with the job ID and no sensitive details", async error => {
            dvMock.mockRejectedValue(error);
            const result = await runCommand("solution.import", { zipfile, importJobId }, flags);
            expect(result).toMatchObject({ ok: false, code: "WRITE_RESULT_UNCERTAIN", details: { importJobId } });
            expect(JSON.stringify(result)).not.toContain("private");
            expect(dvMock).toHaveBeenCalledOnce();
        },
    );

    it("reports uncertainty when Dataverse omits its operation ID", async () => {
        dvMock.mockResolvedValue({ status: 200, body: {} });
        const result = await runCommand("solution.import", { zipfile, importJobId }, flags);
        expect(result).toMatchObject({ ok: false, code: "WRITE_RESULT_UNCERTAIN", details: { importJobId } });
    });

    it("reports deterministic rejection without exposing remote details", async () => {
        dvMock.mockRejectedValue(new OperatorError("DATAVERSE_HTTP_400", "private response"));
        const result = await runCommand("solution.import", { zipfile, importJobId }, flags);
        expect(result).toMatchObject({ ok: false, code: "DATAVERSE_HTTP_400" });
        expect(JSON.stringify(result)).not.toContain("private");
    });
});
