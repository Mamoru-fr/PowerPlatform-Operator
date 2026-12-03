import { beforeEach, describe, expect, it, vi } from "vitest";

const dvMock = vi.hoisted(() => vi.fn());
const pagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: (...args: unknown[]) => dvMock(...args) }));
vi.mock("../../lib/dataverse/paging.js", () => ({ allPages: (...args: unknown[]) => pagesMock(...args) }));

import type { ApplicationContext } from "../../application/context.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import { environmentVariableValueSetCommand } from "../../application/controllers/environment-variables.js";
import { setExistingEnvironmentVariableValue } from "../../lib/environment-variables/repository.js";
import { OperatorError } from "../../lib/core/errors.js";

const definitionId = "00000000-0000-4000-8000-000000000001";
const valueId = "00000000-0000-4000-8000-000000000002";
const otherId = "00000000-0000-4000-8000-000000000003";
const etag = 'W/"42"';
const input = { definitionId, valueId, etag, value: "new text" };
const context: ApplicationContext = {
    auth: { tokenProvider: { async getToken() { throw new Error("offline"); }, clearMemoryCache() {} } },
};
const provider = context.auth.tokenProvider;
const registry = new CommandRegistry();
registry.register(environmentVariableValueSetCommand);

function row() {
    return { environmentvariablevalueid: valueId, _environmentvariabledefinitionid_value: definitionId, "@odata.etag": etag };
}

describe("environment-variable.value.set — existing row only", () => {
    beforeEach(() => {
        dvMock.mockReset();
        pagesMock.mockReset();
        dvMock.mockImplementation(async (path: string, init?: RequestInit) => {
            if (path.startsWith("EntityDefinitions")) return { status: 200, body: { IsOptimisticConcurrencyEnabled: true } };
            if (init?.method === "PATCH") {
                return { status: 204, body: null };
            }
            return { status: 200, body: { environmentvariabledefinitionid: definitionId, type: 100000000 } };
        });
        pagesMock.mockResolvedValue([row()]);
    });

    it("requires WRITE confirmation and delegates the provider for every call", async () => {
        const denied = await runCommand("environment-variable.value.set", input, { registry, context });
        expect(denied).toMatchObject({ ok: false, code: "WRITE_CONFIRMATION_REQUIRED" });
        expect(dvMock).not.toHaveBeenCalled();

        const result = await runCommand("environment-variable.value.set", input, { registry, context, confirmedWrite: true });
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.data).toEqual({ valueId, definitionId });
        expect(dvMock).toHaveBeenLastCalledWith(
            `environmentvariablevalues(${valueId})`,
            { method: "PATCH", headers: { "If-Match": etag }, body: JSON.stringify({ value: input.value }) },
            { tokenProvider: provider },
        );
        for (const call of dvMock.mock.calls) expect(call[2]).toEqual({ tokenProvider: provider });
        expect(pagesMock).toHaveBeenCalledWith(
            expect.stringContaining(`_environmentvariabledefinitionid_value eq ${definitionId}`),
            2,
            { tokenProvider: provider },
        );
        expect(dvMock.mock.calls.filter(call => call[1]?.method === "PATCH")).toHaveLength(1);
    });

    it("is exposed by the default registry", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        expect(getCommandRegistry().list().some(command => command.id === "environment-variable.value.set")).toBe(true);
    });

    it.each([
        { ...input, valueId: "bad" },
        { ...input, definitionId: "../bad" },
        { ...input, etag: "*" },
        { ...input, etag: '"one", "two"' },
        { ...input, etag: 'W/"42"\r\nInjected: x' },
        { ...input, value: "a".repeat(2001) },
        { ...input, value: 42 },
    ])("rejects invalid input without I/O: %#", async invalid => {
        await expect(setExistingEnvironmentVariableValue(invalid, provider)).rejects.toBeInstanceOf(OperatorError);
        expect(dvMock).not.toHaveBeenCalled();
        expect(pagesMock).not.toHaveBeenCalled();
    });

    it.each([false, null, undefined])("requires confirmed optimistic concurrency: %s", async enabled => {
        dvMock.mockResolvedValueOnce({ status: 200, body: { IsOptimisticConcurrencyEnabled: enabled } });
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toBeInstanceOf(OperatorError);
        expect(pagesMock).not.toHaveBeenCalled();
    });

    it.each([100000001, 100000002, 100000003, 100000004, 100000005, 123, null])(
        "rejects unsupported type %s", async type => {
            dvMock.mockResolvedValueOnce({ status: 200, body: { IsOptimisticConcurrencyEnabled: true } });
            dvMock.mockResolvedValueOnce({ status: 200, body: { environmentvariabledefinitionid: definitionId, type } });
            await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toBeInstanceOf(OperatorError);
            expect(pagesMock).not.toHaveBeenCalled();
        },
    );

    it("rejects a mismatched definition", async () => {
        dvMock.mockResolvedValueOnce({ status: 200, body: { IsOptimisticConcurrencyEnabled: true } });
        dvMock.mockResolvedValueOnce({ status: 200, body: { environmentvariabledefinitionid: otherId, type: 100000000 } });
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toBeInstanceOf(OperatorError);
        expect(pagesMock).not.toHaveBeenCalled();
    });

    it.each([
        { rows: [] },
        { rows: [row(), { ...row(), environmentvariablevalueid: otherId }] },
        { rows: [{ ...row(), environmentvariablevalueid: otherId }] },
        { rows: [{ ...row(), _environmentvariabledefinitionid_value: otherId }] },
        { rows: [{ ...row(), "@odata.etag": 'W/"different"' }] },
        { rows: [{ ...row(), "@odata.etag": undefined }] },
    ])("refuses missing, ambiguous, unrelated or stale observed rows: %#", async ({ rows }) => {
        pagesMock.mockResolvedValue(rows);
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toBeInstanceOf(OperatorError);
        expect(dvMock.mock.calls.some(call => call[1]?.method === "PATCH")).toBe(false);
    });

    it("refuses an absent delegated provider before I/O", async () => {
        // @ts-expect-error Runtime callers must not silently fall back to another identity.
        await expect(setExistingEnvironmentVariableValue(input, undefined)).rejects.toBeInstanceOf(OperatorError);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("detects an additional value on a later page with the real paging helper", async () => {
        const { allPages } = await vi.importActual<typeof import("../../lib/dataverse/paging.js")>("../../lib/dataverse/paging.js");
        pagesMock.mockImplementation(allPages);
        dvMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions")) return { status: 200, body: { IsOptimisticConcurrencyEnabled: true } };
            if (path.startsWith("environmentvariabledefinitions")) return { status: 200, body: { environmentvariabledefinitionid: definitionId, type: 100000000 } };
            if (path.startsWith("environmentvariablevalues?")) return {
                status: 200,
                body: { value: [row()], "@odata.nextLink": "https://example.invalid/api/data/v9.2/next" },
            };
            return { status: 200, body: { value: [{ ...row(), environmentvariablevalueid: otherId }] } };
        });
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toMatchObject({ code: "ENVIRONMENT_VARIABLE_VALUE_AMBIGUOUS" });
        expect(dvMock).toHaveBeenLastCalledWith("next", {}, { tokenProvider: provider });
        expect(dvMock.mock.calls.some(call => call[1]?.method === "PATCH")).toBe(false);
    });

    it.each([
        new Error("network failure; sensitive details"),
        new OperatorError("DATAVERSE_HTTP_500", "server error; sensitive details"),
        new OperatorError("DATAVERSE_HTTP_408", "timeout; sensitive details"),
    ])("reports uncertain writes without leaking or retrying", async error => {
        dvMock.mockImplementation(async (path: string, init?: RequestInit) => {
            if (init?.method === "PATCH") throw error;
            if (path.startsWith("EntityDefinitions")) return { status: 200, body: { IsOptimisticConcurrencyEnabled: true } };
            return { status: 200, body: { environmentvariabledefinitionid: definitionId, type: 100000000 } };
        });
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toMatchObject({ code: "WRITE_RESULT_UNCERTAIN" });
        expect(dvMock.mock.calls.filter(call => call[1]?.method === "PATCH")).toHaveLength(1);
    });

    it.each(["DATAVERSE_NOT_FOUND", "DATAVERSE_ETAG_CONFLICT", "DATAVERSE_HTTP_403"])(
        "preserves deterministic rejection code %s without remote message", async code => {
            dvMock.mockImplementation(async (path: string, init?: RequestInit) => {
                if (init?.method === "PATCH") throw new OperatorError(code, "sensitive details");
                if (path.startsWith("EntityDefinitions")) return { status: 200, body: { IsOptimisticConcurrencyEnabled: true } };
                return { status: 200, body: { environmentvariabledefinitionid: definitionId, type: 100000000 } };
            });
            await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toMatchObject({
                code, message: expect.not.stringContaining("sensitive"),
            });
        },
    );

    it("treats an unexpected successful status as uncertain", async () => {
        dvMock.mockImplementation(async (path: string, init?: RequestInit) => {
            if (init?.method === "PATCH") {
                return { status: 200, body: null };
            }
            if (path.startsWith("EntityDefinitions")) return { status: 200, body: { IsOptimisticConcurrencyEnabled: true } };
            return { status: 200, body: { environmentvariabledefinitionid: definitionId, type: 100000000 } };
        });
        await expect(setExistingEnvironmentVariableValue(input, provider)).rejects.toMatchObject({ code: "WRITE_RESULT_UNCERTAIN" });
    });
});
