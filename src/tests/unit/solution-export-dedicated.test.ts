import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ dv: vi.fn(), outputDir: `./.solution-export-test-${Date.now()}-${Math.random().toString(16).slice(2)}` }));
vi.mock("../../lib/dataverse/client.js", () => ({ dv: mocks.dv }));
vi.mock("../../lib/core/config.js", () => ({ config: { outputDir: mocks.outputDir } }));

import { solutionExportCommand } from "../../application/controllers/solutions.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import { unwrapArtifact } from "../../lib/security/artifact-policy.js";
import { solutionZip } from "./solution-zip-fixture.js";

const registry = new CommandRegistry();
registry.register(solutionExportCommand);
const context: ApplicationContext = {
    auth: { tokenProvider: { async getToken() { throw new Error("offline"); }, clearMemoryCache() {} } },
};
const zip = solutionZip();
const base64 = zip.toString("base64");
function mutatedZip(change: (bytes: Buffer, central: number) => void, source = zip): Buffer {
    const bytes = Buffer.from(source);
    change(bytes, bytes.readUInt32LE(bytes.length - 6));
    return bytes;
}
const input = () => ({ solutionName: "Example_Solution", managed: false, fileName: `${randomUUID()}.zip` });
const options = { context, registry, confirmedWrite: true, confirmedCritical: true };

beforeEach(() => {
    mocks.dv.mockReset();
    mocks.dv.mockResolvedValue({ status: 200, etag: null, body: { ExportSolutionFile: base64 } });
});
afterAll(async () => { await rm(mocks.outputDir, { recursive: true, force: true }); });

describe("solution.export offline", () => {
    it("is exposed by the default registry as a critical operation", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        expect(getCommandRegistry().list().find(command => command.id === "solution.export")?.effect).toBe("CRITICAL");
    });

    it("requires both confirmations before any request", async () => {
        for (const flags of [{}, { confirmedWrite: true }, { confirmedCritical: true }]) {
            const result = await runCommand("solution.export", input(), { context, registry, ...flags });
            expect(result.ok).toBe(false);
        }
        expect(mocks.dv).not.toHaveBeenCalled();
    });

    it("exports the binary exclusively with private permissions and RECOVERY metadata", async () => {
        const request = input();
        const result = await runCommand<unknown, { path: string; metadataPath: string; artifactSecurityClass: string; warning: string }>(
            "solution.export", request, options,
        );
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("expected export");
        expect(mocks.dv).toHaveBeenCalledOnce();
        const [path, init, dvOptions] = mocks.dv.mock.calls[0];
        expect(path).toBe("ExportSolution");
        expect(JSON.parse(init.body)).toEqual({ SolutionName: request.solutionName, Managed: false });
        expect(dvOptions.tokenProvider).toBe(context.auth.tokenProvider);
        expect(result.data.artifactSecurityClass).toBe("RECOVERY");
        expect(result.data.warning).toMatch(/published/i);
        expect(result.data.path).toContain(resolve(mocks.outputDir, "exports"));
        expect(await readFile(result.data.path)).toEqual(zip);
        expect((await stat(result.data.path)).mode & 0o777).toBe(0o600);
        expect((await stat(result.data.metadataPath)).mode & 0o777).toBe(0o600);
        const metadata = JSON.parse(await readFile(result.data.metadataPath, "utf8"));
        expect(metadata.artifactSecurityClass).toBe("RECOVERY");
        expect(unwrapArtifact(metadata)).toEqual({ fileName: request.fileName, format: "zip" });
        expect(JSON.stringify(result)).not.toContain(base64);
        expect(JSON.stringify(metadata)).not.toContain(base64);
    });

    it("supports a larger managed export without publishing", async () => {
        const largerZip = solutionZip([{ name: "customizations.xml", data: randomBytes(1024 * 1024) }], true);
        mocks.dv.mockResolvedValue({ status: 200, body: { ExportSolutionFile: largerZip.toString("base64") } });
        const request = { ...input(), managed: true };
        const result = await runCommand<unknown, { path: string }>("solution.export", request, options);
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("expected export");
        expect(await readFile(result.data.path)).toEqual(largerZip);
        expect(mocks.dv).toHaveBeenCalledOnce();
        expect(JSON.parse(mocks.dv.mock.calls[0][1].body)).toEqual({ SolutionName: request.solutionName, Managed: true });
    });

    it.each([false, true])("validates deflated data (descriptor=%s) before preserving the exact ZIP", async (descriptor) => {
        const valid = solutionZip([
            { name: "solution.xml", data: Buffer.from("<ImportExportXml />") },
            { name: "WebResources/example.js", data: Buffer.from("console.log('synthetic');") },
        ], true, descriptor);
        mocks.dv.mockResolvedValue({ body: { ExportSolutionFile: valid.toString("base64") } });
        const result = await runCommand<unknown, { path: string }>("solution.export", input(), options);
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("expected valid deflate export");
        expect(await readFile(result.data.path)).toEqual(valid);
    });

    it("accepts classic unsigned descriptors and an exact final archive comment", async () => {
        const signed = solutionZip(undefined, true, true);
        const central = signed.readUInt32LE(signed.length - 6);
        const unsigned = Buffer.concat([signed.subarray(0, central - 16), signed.subarray(central - 12)]);
        unsigned.writeUInt32LE(central - 4, unsigned.length - 6);
        const comment = Buffer.from("synthetic archive comment");
        unsigned.writeUInt16LE(comment.length, unsigned.length - 2);
        const valid = Buffer.concat([unsigned, comment]);
        mocks.dv.mockResolvedValue({ body: { ExportSolutionFile: valid.toString("base64") } });
        const result = await runCommand<unknown, { path: string }>("solution.export", input(), options);
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("expected valid commented export");
        expect(await readFile(result.data.path)).toEqual(valid);
    });

    it("never overwrites existing output or metadata", async () => {
        const request = input();
        const directory = resolve(mocks.outputDir, "exports");
        await mkdir(directory, { recursive: true });
        await writeFile(resolve(directory, request.fileName), "existing");
        const result = await runCommand("solution.export", request, options);
        expect(result.ok).toBe(false);
        expect(await readFile(resolve(directory, request.fileName), "utf8")).toBe("existing");
        const metadataRequest = input();
        await writeFile(resolve(directory, `${metadataRequest.fileName}.recovery.json`), "existing metadata");
        const second = await runCommand("solution.export", metadataRequest, options);
        expect(second.ok).toBe(false);
        expect(await readFile(resolve(directory, `${metadataRequest.fileName}.recovery.json`), "utf8")).toBe("existing metadata");
    });

    it("refuses a ZIP path that is a symbolic link", async () => {
        const request = input();
        const directory = resolve(mocks.outputDir, "exports");
        await mkdir(directory, { recursive: true });
        const target = resolve(directory, `${randomUUID()}.txt`);
        await writeFile(target, "untouched");
        await symlink(target, resolve(directory, request.fileName));
        expect((await runCommand("solution.export", request, options)).ok).toBe(false);
        expect(await readFile(target, "utf8")).toBe("untouched");
    });

    it.each([
        { solutionName: "", managed: false, fileName: "a.zip" },
        { solutionName: "bad'name", managed: false, fileName: "a.zip" },
        { solutionName: "ok", fileName: "a.zip" },
        { solutionName: "ok", managed: false, fileName: "../escape.zip" },
        { solutionName: "ok", managed: false, fileName: "no-zip" },
        { solutionName: "ok", managed: false, fileName: "a.zip", publish: true },
    ])("rejects invalid input without calling Dataverse", async (invalid) => {
        expect((await runCommand("solution.export", invalid, options)).ok).toBe(false);
        expect(mocks.dv).not.toHaveBeenCalled();
    });

    it.each(["not-base64", Buffer.from("not a zip").toString("base64"), "", null])(
        "rejects malformed or non-ZIP export responses", async (response) => {
            mocks.dv.mockResolvedValue({ status: 200, body: { ExportSolutionFile: response } });
            expect((await runCommand("solution.export", input(), options)).ok).toBe(false);
        },
    );

    it.each([
        ["signature only", Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3])],
        ["truncated end", zip.subarray(0, -1)],
        ["truncated data", zip.subarray(0, 35)],
        ["corrupt data", (() => { const bytes = Buffer.from(zip); bytes[42] ^= 1; return bytes; })()],
        ["trailing data", Buffer.concat([zip, Buffer.from("SYNTHETIC_ZIP_SECRET")])],
        ["unsafe filename", solutionZip([{ name: "../SYNTHETIC_ZIP_SECRET", data: Buffer.from("secret") }])],
        ["compression bomb", solutionZip([{ name: "SYNTHETIC_ZIP_SECRET", data: Buffer.alloc(1024 * 1024) }], true)],
        ["empty archive", solutionZip([])],
        ["duplicate names", solutionZip([
            { name: "Solution.xml", data: Buffer.from("one") },
            { name: "solution.xml", data: Buffer.from("two") },
        ])],
        ["central size mismatch", mutatedZip((bytes, central) => bytes.writeUInt32LE(999, central + 24))],
        ["local filename mismatch", mutatedZip((bytes) => { bytes[30] ^= 1; })],
        ["overlapping local entry", mutatedZip((bytes, central) => bytes.writeUInt32LE(1, central + 42))],
        ["multidisk archive", mutatedZip((bytes) => bytes.writeUInt16LE(1, bytes.length - 18))],
        ["multidisk entry", mutatedZip((bytes, central) => bytes.writeUInt16LE(1, central + 34))],
        ["invalid UTF-8 name", mutatedZip((bytes, central) => {
            bytes.writeUInt16LE(0x0800, 6);
            bytes.writeUInt16LE(0x0800, central + 8);
            bytes[30] = 0xff;
            bytes[central + 46] = 0xff;
        })],
        ["excessive entry count", mutatedZip((bytes) => {
            bytes.writeUInt16LE(10_001, bytes.length - 14);
            bytes.writeUInt16LE(10_001, bytes.length - 12);
        })],
        ["oversized entry", mutatedZip((bytes, central) => {
            bytes.writeUInt32LE(128 * 1024 * 1024 + 1, central + 24);
            bytes.writeUInt32LE(128 * 1024 * 1024 + 1, 22);
        })],
        ["encrypted entry", mutatedZip((bytes, central) => {
            bytes.writeUInt16LE(1, 6);
            bytes.writeUInt16LE(1, central + 8);
        })],
        ["unsupported method", mutatedZip((bytes, central) => {
            bytes.writeUInt16LE(99, 8);
            bytes.writeUInt16LE(99, central + 10);
        })],
        ["symbolic link", mutatedZip((bytes, central) => bytes.writeUInt32LE(0xa1ff0000, central + 38))],
        ["corrupt deflate", mutatedZip((bytes) => { bytes[42] = 0xff; }, solutionZip(undefined, true))],
        ["forged CRC in both headers", mutatedZip((bytes, central) => {
            bytes.writeUInt32LE(0, 14);
            bytes.writeUInt32LE(0, central + 16);
        })],
        ["forged decompressed size", mutatedZip((bytes, central) => {
            bytes.writeUInt32LE(1, 22);
            bytes.writeUInt32LE(1, central + 24);
        }, solutionZip(undefined, true))],
        ["corrupt descriptor", mutatedZip((bytes, central) => {
            bytes[central - 1] ^= 1;
        }, solutionZip(undefined, true, true))],
        ["unused bytes after deflate stream", (() => {
            const original = solutionZip(undefined, true);
            const central = original.readUInt32LE(original.length - 6);
            const bytes = Buffer.concat([original.subarray(0, central), Buffer.from([0]), original.subarray(central)]);
            bytes.writeUInt32LE(bytes.readUInt32LE(18) + 1, 18);
            bytes.writeUInt32LE(bytes.readUInt32LE(central + 1 + 20) + 1, central + 1 + 20);
            bytes.writeUInt32LE(central + 1, bytes.length - 6);
            return bytes;
        })()],
    ])("rejects %s without artifacts or sensitive diagnostics", async (_label, bytes) => {
        mocks.dv.mockResolvedValue({ body: { ExportSolutionFile: bytes.toString("base64") } });
        const request = input();
        const result = await runCommand("solution.export", request, options);
        expect(result.ok).toBe(false);
        if (result.ok) throw new Error("expected invalid archive");
        expect(result.code).toBe("SOLUTION_EXPORT_INVALID_RESPONSE");
        expect(JSON.stringify(result)).not.toContain("SYNTHETIC_ZIP_SECRET");
        expect(JSON.stringify(result)).not.toContain(bytes.toString("base64"));
        const files = await readdir(resolve(mocks.outputDir, "exports")).catch(() => []);
        expect(files).not.toContain(request.fileName);
        expect(files).not.toContain(`${request.fileName}.recovery.json`);
    });

    it("does not propagate a sensitive server error or leave its contents on disk", async () => {
        const marker = "SYNTHETIC_BINARY_SECRET";
        mocks.dv.mockRejectedValue(new Error(marker));
        const request = input();
        const result = await runCommand("solution.export", request, options);
        expect(result.ok).toBe(false);
        expect(JSON.stringify(result)).not.toContain(marker);
        const directory = resolve(mocks.outputDir, "exports");
        const files = await readdir(directory).catch(() => []);
        expect(files).not.toContain(request.fileName);
    });
});
