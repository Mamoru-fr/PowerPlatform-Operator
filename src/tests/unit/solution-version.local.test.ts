import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessToken } from "@azure/identity";

const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));

import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import { solutionVersionCommand } from "../../application/controllers/solutions.js";
import { updateSolutionVersion } from "../../lib/solution-explorer.js";
import { OperatorError } from "../../lib/core/errors.js";

const solutionId = "00000000-0000-4000-8000-000000000007";
const registry = new CommandRegistry();
registry.register(solutionVersionCommand);
const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {
                // No token is acquired in this test.
            },
        },
    },
};

describe("solution.version (local, Dataverse mocked)", () => {
    beforeEach(() => {
        dvMock.mockReset();
        dvMock.mockResolvedValue({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
        });
    });

    it("is a WRITE command and refuses before Dataverse unless confirmed", async () => {
        expect(solutionVersionCommand.effect).toBe("WRITE");
        const result = await runCommand(
            "solution.version",
            { solutionId, version: "1.2.3.5" },
            { registry, context },
        );
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("increments only an explicitly unmanaged solution with strict version and ETag PATCH", async () => {
        const result = await runCommand(
            "solution.version",
            { solutionId, version: "1.2.3.5" },
            { registry, context, confirmedWrite: true },
        );

        expect(result.ok).toBe(true);
        expect(dvMock).toHaveBeenNthCalledWith(
            1,
            `solutions(${solutionId})?$select=solutionid,ismanaged,version`,
            { method: "GET" },
            { tokenProvider: context.auth.tokenProvider },
        );
        expect(dvMock).toHaveBeenNthCalledWith(
            2,
            `solutions(${solutionId})`,
            {
                method: "PATCH",
                headers: { "If-Match": 'W/"42"' },
                body: JSON.stringify({ version: "1.2.3.5" }),
            },
            { tokenProvider: context.auth.tokenProvider },
        );
    });

    it.each(["1.2.3", "1.2.3.4.5", "01.2.3.4", "1.-2.3.4", "1.2.3.x", "1.2.3.4\nIf-Match: *"])(
        "rejects malformed target version %s without I/O",
        async version => {
            await expect(updateSolutionVersion({ solutionId, version })).rejects.toThrow();
            expect(dvMock).not.toHaveBeenCalled();
        },
    );

    it.each(["1.2.3.4", "1.2.3.3"])("rejects a non-increasing version %s", async version => {
        await expect(updateSolutionVersion({ solutionId, version })).rejects.toThrow(/greater|increase/i);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it("rejects managed or indeterminate solutions without writing", async () => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, ismanaged: true, version: "1.2.3.4" },
        });
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toThrow(/unmanaged/i);
        expect(dvMock).toHaveBeenCalledTimes(1);

        dvMock.mockReset().mockResolvedValueOnce({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, version: "1.2.3.4" },
        });
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toThrow(/unmanaged/i);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it("refuses a missing ETag rather than sending an unconditional update", async () => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: null,
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
        });
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toThrow(/ETag/i);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it.each(["*", " * ", "42", 'W/"42"\n', '"42", "43"', 'w/"42"', '"bad value"'])(
        "refuses invalid or wildcard ETag %s without writing",
        async etag => {
            dvMock.mockResolvedValueOnce({
                status: 200,
                etag,
                body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
            });
            await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toThrow(/ETag/i);
            expect(dvMock).toHaveBeenCalledTimes(1);
        },
    );

    it.each(['"42"', 'W/"42"'])("accepts valid entity tag %s", async etag => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag,
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
        });
        await updateSolutionVersion({ solutionId, version: "1.2.3.5" });
        expect(dvMock).toHaveBeenNthCalledWith(2, expect.any(String), expect.objectContaining({
            headers: { "If-Match": etag },
        }));
    });

    it("uses a valid body ETag when Dataverse omits the response ETag header", async () => {
        const bodyEtag = 'W/"43"';
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: null,
            body: {
                solutionid: solutionId,
                ismanaged: false,
                version: "1.2.3.4",
                "@odata.etag": bodyEtag,
            },
        });
        await updateSolutionVersion({ solutionId, version: "1.2.3.5" });
        expect(dvMock).toHaveBeenNthCalledWith(2, expect.any(String), expect.objectContaining({
            headers: { "If-Match": bodyEtag },
        }));
    });

    it.each([
        ["network", new TypeError("fetch failed")],
        ["timeout", new OperatorError("DATAVERSE_HTTP_408", "request timed out")],
        ["server", new OperatorError("DATAVERSE_HTTP_503", "service unavailable")],
        ["malformed response", new SyntaxError("invalid JSON")],
    ])("reports %s failures after PATCH as uncertain and requires a read before retry", async (_name, error) => {
        dvMock.mockReset()
            .mockResolvedValueOnce({
                status: 200,
                etag: 'W/"42"',
                body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
            })
            .mockRejectedValueOnce(error);
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toMatchObject({
            code: "WRITE_RESULT_UNCERTAIN",
            message: expect.stringMatching(/may have succeeded.*(re-read|read).*retry/i),
        });
        expect(dvMock).toHaveBeenCalledTimes(2);
    });

    it.each([
        new OperatorError("DATAVERSE_ETAG_CONFLICT", "conflict"),
        new OperatorError("DATAVERSE_NOT_FOUND", "not found"),
        new OperatorError("DATAVERSE_HTTP_400", "bad request"),
        new OperatorError("DATAVERSE_HTTP_429", "throttled"),
    ])("preserves safe Dataverse 4xx error $code", async error => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
        }).mockRejectedValueOnce(error);
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toBe(error);
        expect(dvMock).toHaveBeenCalledTimes(2);
    });

    it("surfaces the uncertainty warning through the command result", async () => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3.4" },
        }).mockRejectedValueOnce(new TypeError("fetch failed"));
        const result = await runCommand(
            "solution.version",
            { solutionId, version: "1.2.3.5" },
            { registry, context, confirmedWrite: true },
        );
        expect(result).toMatchObject({
            ok: false,
            code: "WRITE_RESULT_UNCERTAIN",
            message: expect.stringMatching(/may have succeeded.*re-read.*retry/i),
        });
        expect(dvMock).toHaveBeenCalledTimes(2);
    });

    it("does not describe a failed GET as an uncertain write", async () => {
        const error = new TypeError("fetch failed");
        dvMock.mockRejectedValueOnce(error);
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toBe(error);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it("refuses malformed stored versions and never sends an upsert", async () => {
        dvMock.mockResolvedValueOnce({
            status: 200,
            etag: 'W/"42"',
            body: { solutionid: solutionId, ismanaged: false, version: "1.2.3" },
        });
        await expect(updateSolutionVersion({ solutionId, version: "1.2.3.5" })).rejects.toThrow(/version/i);
        expect(dvMock).toHaveBeenCalledTimes(1);
        expect(dvMock).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ method: "POST" }),
        );
    });

    it("validates the solution id before any request", async () => {
        await expect(updateSolutionVersion({ solutionId: "not-a-guid", version: "1.2.3.5" })).rejects.toThrow();
        expect(dvMock).not.toHaveBeenCalled();
    });
});
