import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import * as fs from "node:fs/promises";
import type { ApplicationContext } from "../../application/context.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import { packSolution, unpackSolution } from "../../lib/solution-explorer.js";
import { solutionPackCommand, solutionUnpackCommand } from "../../application/controllers/solutions.js";

const execFileMock = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFile: execFileMock }));
vi.mock("node:fs/promises", async (importOriginal) => {
    const original = await importOriginal<typeof import("node:fs/promises")>();
    return { ...original, lstat: vi.fn(original.lstat), unlink: vi.fn(original.unlink) };
});

let root: string;
let folder: string;
let zipfile: string;

beforeEach(async () => {
    root = join(process.cwd(), `.pac-test-${randomUUID()}`);
    folder = join(root, "source folder; literal");
    zipfile = join(root, "solution.zip");
    await mkdir(folder, { recursive: true });
    vi.mocked(fs.lstat).mockClear();
    vi.mocked(fs.unlink).mockClear();
    execFileMock.mockReset().mockImplementation((_file, args: string[], _options, callback) => {
        const output = args[1] === "pack" ? args[3]! : join(args[5]!, "unpacked-file");
        void writeFile(output, "synthetic").then(() => callback(null, "", ""), callback);
    });
});
afterEach(async () => {
    vi.mocked(fs.lstat).mockRestore();
    vi.mocked(fs.unlink).mockRestore();
    await rm(root, { recursive: true, force: true });
});

describe("offline solution PAC operations", () => {
    it.skipIf(process.platform === "win32")("creates a ZIP inaccessible to other local users", async () => {
        await packSolution({ folder, zipfile });
        expect((await fs.stat(zipfile)).mode & 0o077).toBe(0);
    });

    it.skipIf(process.platform === "win32")("rejects a PAC output whose permissions become unsafe", async () => {
        execFileMock.mockImplementation((_file, _args, _options, callback) => {
            void writeFile(zipfile, "synthetic").then(() => fs.chmod(zipfile, 0o644))
                .then(() => callback(null, "", ""), callback);
        });
        await expect(packSolution({ folder, zipfile })).rejects.toMatchObject({ code: "SOLUTION_PAC_FAILED" });
        await expect(fs.stat(zipfile)).rejects.toMatchObject({ code: "ENOENT" });
    });

    it.skipIf(process.platform === "win32")("reports an unsafe replaced ZIP without deleting the replacement", async () => {
        execFileMock.mockImplementation((_file, _args, _options, callback) => {
            void fs.rename(zipfile, join(root, "reserved.zip"))
                .then(() => writeFile(zipfile, "replacement", { mode: 0o644 }))
                .then(() => fs.chmod(zipfile, 0o644))
                .then(() => callback(null, "", ""), callback);
        });
        await expect(packSolution({ folder, zipfile })).rejects.toMatchObject({
            code: "SOLUTION_PAC_FAILED",
            message: expect.stringMatching(/unsafe permissions.*inspect/i),
        });
        expect(await readFile(zipfile, "utf8")).toBe("replacement");
    });

    it("packs and unpacks using fixed executable and separate arguments", async () => {
        await packSolution({ folder, zipfile });
        expect(execFileMock).toHaveBeenLastCalledWith("pac", ["solution", "pack", "--zipfile", zipfile, "--folder", folder], expect.any(Object), expect.any(Function));
        await writeFile(zipfile, "synthetic");
        const destination = join(root, "unpacked");
        await unpackSolution({ folder: destination, zipfile });
        expect(execFileMock).toHaveBeenLastCalledWith("pac", ["solution", "unpack", "--zipfile", zipfile, "--folder", destination], expect.any(Object), expect.any(Function));
    });

    it("rejects invalid input and preexisting outputs before invoking PAC", async () => {
        await expect(packSolution({ folder: "", zipfile })).rejects.toThrow();
        await expect(packSolution({ folder, zipfile: `${zipfile}\0` })).rejects.toThrow();
        await expect(packSolution({ folder, zipfile: join(root, "bad.txt") })).rejects.toThrow();
        await expect(packSolution({ folder: zipfile, zipfile })).rejects.toThrow();
        await expect(unpackSolution({ folder: join(root, "dest"), zipfile })).rejects.toThrow();
        await writeFile(zipfile, "synthetic");
        await expect(packSolution({ folder, zipfile })).rejects.toThrow();
        expect(await readFile(zipfile, "utf8")).toBe("synthetic");
        await writeFile(join(folder, "occupied"), "synthetic");
        await expect(unpackSolution({ folder, zipfile })).rejects.toThrow();
        const link = join(root, "destination-link");
        await symlink(folder, link);
        await expect(unpackSolution({ folder: link, zipfile })).rejects.toThrow();
        expect(execFileMock).not.toHaveBeenCalled();
    });

    it.each(["ENOENT", "failure"])("surfaces %s without disclosing PAC output or paths", async (code) => {
        execFileMock.mockImplementation((_file, _args, _options, callback) => {
            callback(Object.assign(new Error(`secret ${folder}`), { code }), "secret stdout", "secret stderr");
        });
        const error = await packSolution({ folder, zipfile }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(Error);
        expect(String(error)).not.toContain(root);
        expect(String(error)).not.toContain("secret");
        expect(String(error)).toMatch(code === "ENOENT" ? /pac.*(not found|install)/i : /pac.*fail/i);
        await expect(readFile(zipfile)).rejects.toMatchObject({ code: "ENOENT" });
    });

    it("rejects successful PAC exits that leave no ZIP or extracted files", async () => {
        execFileMock.mockImplementation((_file, _args, _options, callback) => callback(null, "", ""));
        await expect(packSolution({ folder, zipfile })).rejects.toMatchObject({ code: "SOLUTION_PAC_FAILED" });
        await expect(readFile(zipfile)).rejects.toMatchObject({ code: "ENOENT" });
        await writeFile(zipfile, "synthetic");
        await expect(unpackSolution({ folder: join(root, "empty-output"), zipfile })).rejects.toMatchObject({ code: "SOLUTION_PAC_FAILED" });
    });

    it("rejects a missing ZIP and empty nested output, but accepts nested extracted files", async () => {
        execFileMock.mockImplementation((_file, _args, _options, callback) => {
            void fs.unlink(zipfile).then(() => callback(null, "", ""), callback);
        });
        await expect(packSolution({ folder, zipfile })).rejects.toMatchObject({ code: "SOLUTION_PAC_FAILED" });
        await writeFile(zipfile, "synthetic");
        execFileMock.mockImplementation((_file, args: string[], _options, callback) => {
            void mkdir(join(args[5]!, "nested")).then(() => callback(null, "", ""), callback);
        });
        await expect(unpackSolution({ folder: join(root, "empty-nested"), zipfile })).rejects.toMatchObject({ code: "SOLUTION_PAC_FAILED" });
        execFileMock.mockImplementation((_file, args: string[], _options, callback) => {
            const nested = join(args[5]!, "nested");
            void mkdir(nested).then(() => writeFile(join(nested, "file"), "synthetic")).then(() => callback(null, "", ""), callback);
        });
        await expect(unpackSolution({ folder: join(root, "nested-output"), zipfile })).resolves.toEqual({ ok: true });
    });

    it.each(["lstat", "unlink"] as const)("reports %s cleanup failure without hiding the PAC failure", async (operation) => {
        execFileMock.mockImplementation((_file, _args, _options, callback) =>
            callback(Object.assign(new Error(`private ${root}`), { code: 1 }), "", ""));
        if (operation === "lstat") {
            const original = vi.mocked(fs.lstat).getMockImplementation()!;
            vi.mocked(fs.lstat).mockImplementation((...args: Parameters<typeof fs.lstat>) => {
                if (args[0] === zipfile) return Promise.reject(Object.assign(new Error(`private ${root}`), { code: "EACCES" }));
                return original(...args);
            });
        } else {
            vi.mocked(fs.unlink).mockRejectedValue(Object.assign(new Error(`private ${root}`), { code: "EACCES" }));
        }
        const error = await packSolution({ folder, zipfile }).catch((caught: unknown) => caught);
        expect(error).toMatchObject({ code: "SOLUTION_PAC_CLEANUP_FAILED" });
        expect(String(error)).toMatch(/PAC.*failed.*cleanup.*failed/i);
        expect(String(error)).not.toContain(root);
    });

    it("preserves a missing PAC diagnosis when cleanup also fails", async () => {
        execFileMock.mockImplementation((_file, _args, _options, callback) =>
            callback(Object.assign(new Error("private"), { code: "ENOENT" }), "", ""));
        vi.mocked(fs.unlink).mockRejectedValue(Object.assign(new Error("private"), { code: "EACCES" }));
        const error = await packSolution({ folder, zipfile }).catch((caught: unknown) => caught);
        expect(error).toMatchObject({ code: "SOLUTION_PAC_CLEANUP_FAILED" });
        expect(String(error)).toMatch(/PAC.*not found.*cleanup failed/i);
        expect(String(error)).not.toContain("private");
    });

    it.each([["solution.pack", solutionPackCommand], ["solution.unpack", solutionUnpackCommand]] as const)("%s requires both confirmations", async (id, command) => {
        const registry = new CommandRegistry();
        registry.register(command);
        const context = {} as ApplicationContext;
        for (const [options, code] of [[{}, "WRITE_CONFIRMATION_REQUIRED"], [{ confirmedWrite: true }, "CRITICAL_CONFIRMATION_REQUIRED"]] as const) {
            const result = await runCommand(id, { folder, zipfile }, { registry, context, ...options });
            expect(result.ok).toBe(false);
            if (!result.ok) expect(result.code).toBe(code);
        }
        expect(execFileMock).not.toHaveBeenCalled();
    });

    it("allows confirmed commands and rejects malformed controller input", async () => {
        const registry = new CommandRegistry();
        registry.register(solutionPackCommand);
        registry.register(solutionUnpackCommand);
        const options = { registry, context: {} as ApplicationContext, confirmedWrite: true, confirmedCritical: true };
        expect((await runCommand("solution.pack", { folder: 42, zipfile }, options)).ok).toBe(false);
        expect(execFileMock).not.toHaveBeenCalled();
        expect((await runCommand("solution.pack", { folder, zipfile }, options)).ok).toBe(true);
        await writeFile(zipfile, "synthetic");
        expect((await runCommand("solution.unpack", { folder: join(root, "out"), zipfile }, options)).ok).toBe(true);
        expect(execFileMock).toHaveBeenCalledTimes(2);
    });
});
