import { beforeEach, describe, expect, it, vi } from "vitest";

const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: (...args: unknown[]) => dvMock(...args) }));

import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import { webresourceUploadCommand } from "../../application/controllers/webresources.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { ApplicationContext } from "../../application/context.js";

const resourceId = "00000000-0000-4000-8000-000000000001";
const solutionId = "00000000-0000-4000-8000-000000000002";
const input = {
    webResourceId: resourceId,
    solutionId,
    name: "test_resource.js",
    type: 3,
    contentBase64: "YQ==",
    acknowledgeSharedUnmanagedLayer: true,
};
const registry = new CommandRegistry();
registry.register(webresourceUploadCommand);
const context: ApplicationContext = {
    auth: { tokenProvider: { getToken: async () => { throw new Error("offline"); }, clearMemoryCache: () => {} } },
};
const run = (value: unknown = input, confirmedWrite = true) =>
    runCommand("webresource.upload", value, { registry, context, confirmedWrite });

describe("webresource upload create-only", () => {
    beforeEach(() => {
        dvMock.mockReset();
        dvMock.mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged: false } });
        dvMock.mockResolvedValueOnce({ status: 201, body: { webresourceid: resourceId } });
    });

    it("requires the normal write confirmation before any Dataverse request", async () => {
        expect((await run(input, false)).ok).toBe(false);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("creates only the explicitly identified resource without publishing", async () => {
        const result = await run();
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.data).toEqual({ webResourceId: resourceId, published: false });
        expect(dvMock).toHaveBeenCalledTimes(2);
        expect(dvMock.mock.calls[0][0]).toBe(`solutions(${solutionId})?$select=solutionid,uniquename,ismanaged`);
        expect(dvMock.mock.calls[0][2]).toEqual({ tokenProvider: context.auth.tokenProvider });
        expect(dvMock.mock.calls[1][0]).toBe("webresourceset?$select=webresourceid");
        expect(dvMock.mock.calls[1][1]).toEqual({
            method: "POST",
            headers: { "MSCRM.SolutionUniqueName": "test_solution", Prefer: "return=representation" },
            body: JSON.stringify({ webresourceid: resourceId, name: "test_resource.js", webresourcetype: 3, content: "YQ==" }),
        });
        expect(dvMock.mock.calls[1][2]).toEqual({ tokenProvider: context.auth.tokenProvider });
    });

    it.each([
        { webResourceId: "bad" }, { solutionId: "bad" }, { contentBase64: "YQ=" },
        { webResourceId: "00000000-0000-0000-0000-000000000000" }, { contentBase64: "YR==" },
        { type: 99 }, { name: "../evil.js" }, { acknowledgeSharedUnmanagedLayer: false },
        { webResourceId: resourceId, extra: true },
    ])("rejects malformed or unacknowledged input %o before requests", async (changes) => {
        expect((await run({ ...input, ...changes })).ok).toBe(false);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it.each([true, null, undefined])("refuses a solution with ismanaged=%s", async (ismanaged) => {
        dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged } });
        expect((await run()).ok).toBe(false);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it("rejects a response naming another solution", async () => {
        dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: resourceId, uniquename: "test_solution", ismanaged: false } });
        expect((await run()).ok).toBe(false);
        expect(dvMock).toHaveBeenCalledTimes(1);
    });

    it("reports possible success if the create response is ambiguous or transport fails", async () => {
        for (const response of [{ status: 201, body: {} }, { status: 201, body: { webresourceid: solutionId } }, { status: 204, body: null }, new Error("connection lost")]) {
            dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged: false } });
            if (response instanceof Error) dvMock.mockRejectedValueOnce(response);
            else dvMock.mockResolvedValueOnce(response);
            const result = await run();
            expect(result.ok).toBe(false);
            if (!result.ok) expect(result.message).toMatch(/may have succeeded/i);
            if (!result.ok && !(response instanceof Error) && response.body && "webresourceid" in response.body) {
                expect(result.message).toContain(solutionId);
            }
        }
    });

    it("never retries or changes an existing resource if create fails", async () => {
        dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged: false } })
            .mockRejectedValueOnce(new Error("duplicate resource"));
        expect((await run()).ok).toBe(false);
        expect(dvMock).toHaveBeenCalledTimes(2);
        expect(dvMock.mock.calls[1][1].method).toBe("POST");
    });

    it.each(["DATAVERSE_HTTP_400", "DATAVERSE_HTTP_403", "DATAVERSE_NOT_FOUND", "DATAVERSE_HTTP_409", "DATAVERSE_ETAG_CONFLICT", "DATAVERSE_HTTP_429"])(
        "preserves deterministic POST failure %s without exposing the response body", async (code) => {
            dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged: false } })
                .mockRejectedValueOnce(new OperatorError(code, `Server echoed ${input.contentBase64}`, { content: input.contentBase64 }));
            const result = await run();
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.code).toBe(code);
                expect(JSON.stringify(result)).not.toContain(input.contentBase64);
                expect(result.message).not.toMatch(/may have succeeded/i);
            }
            expect(dvMock).toHaveBeenCalledTimes(2);
        },
    );

    it.each([new OperatorError("DATAVERSE_HTTP_408", "timeout"), new OperatorError("DATAVERSE_HTTP_500", "server error"), new Error("network error")])(
        "reports an uncertain write after timeout, server or network failure", async (failure) => {
            dvMock.mockReset().mockResolvedValueOnce({ status: 200, body: { solutionid: solutionId, uniquename: "test_solution", ismanaged: false } })
                .mockRejectedValueOnce(failure);
            const result = await run();
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.code).toBe("WEBRESOURCE_CREATE_UNCERTAIN");
                expect(result.message).toMatch(/may have succeeded/i);
            }
            expect(dvMock).toHaveBeenCalledTimes(2);
        },
    );
});
