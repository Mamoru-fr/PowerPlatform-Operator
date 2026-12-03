import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../../application/context.js";
import { runCommand } from "../../application/run.js";
import { OperatorError } from "../../lib/core/errors.js";

const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: dvMock }));

const provider = {
    async getToken(): Promise<never> { throw new Error("offline"); },
    clearMemoryCache(): void {},
};
const context: ApplicationContext = { auth: { tokenProvider: provider } };
const id = "00000000-0000-4000-8000-000000000001";

describe("solution.component.publish", () => {
    beforeEach(() => {
        dvMock.mockReset().mockResolvedValue({ status: 204, body: null });
    });

    it("is registered as a WRITE and requires confirmation", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        expect(getCommandRegistry().list().find(command => command.id === "solution.component.publish")?.effect).toBe("WRITE");
        const result = await runCommand("solution.component.publish", {
            kind: "webresource", identifier: id, acknowledgeSharedUnmanagedLayer: true,
        }, { context });
        expect(result).toMatchObject({ ok: false, code: "WRITE_CONFIRMATION_REQUIRED" });
        expect(dvMock).not.toHaveBeenCalled();
    });

    it.each([
        ["table", "demo_table", "<entities><entity>demo_table</entity></entities>"],
        ["optionset", "demo_choices", "<optionsets><optionset>demo_choices</optionset></optionsets>"],
        ["dashboard", id, `<dashboards><dashboard>${id}</dashboard></dashboards>`],
        ["webresource", id, `<webresources><webresource>${id}</webresource></webresources>`],
    ])("publishes exactly one %s using the delegated provider", async (kind, identifier, fragment) => {
        const result = await runCommand<unknown, { requested: boolean; warning: string }>(
            "solution.component.publish",
            { kind, identifier, acknowledgeSharedUnmanagedLayer: true },
            { context, confirmedWrite: true },
        );
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("Expected publish request.");
        expect(result.data.requested).toBe(true);
        expect(result.data.warning).toMatch(/shared/i);
        expect(dvMock).toHaveBeenCalledOnce();
        expect(dvMock).toHaveBeenCalledWith("PublishXml", {
            method: "POST",
            body: JSON.stringify({ ParameterXml: `<importexportxml>${fragment}</importexportxml>` }),
        }, { tokenProvider: provider });
    });

    it.each([
        undefined, null, {}, { kind: "webresource", identifier: id },
        { kind: "ribbon", identifier: id, acknowledgeSharedUnmanagedLayer: true },
        { kind: "sitemap", identifier: id, acknowledgeSharedUnmanagedLayer: true },
        { kind: "table", identifier: "account</entity><entity>contact", acknowledgeSharedUnmanagedLayer: true },
        { kind: "optionset", identifier: "bad&name", acknowledgeSharedUnmanagedLayer: true },
        { kind: "webresource", identifier: "00000000-0000-0000-0000-000000000000", acknowledgeSharedUnmanagedLayer: true },
        { kind: "dashboard", identifier: "bad", acknowledgeSharedUnmanagedLayer: true },
        { kind: "webresource", identifier: id, acknowledgeSharedUnmanagedLayer: true, other: id },
    ])("rejects unsafe input before contacting Dataverse: %s", async input => {
        const result = await runCommand("solution.component.publish", input, { context, confirmedWrite: true });
        expect(result.ok).toBe(false);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("warns that a table publication includes associated components", async () => {
        const result = await runCommand<unknown, { warning: string }>("solution.component.publish", {
            kind: "table", identifier: "demo_table", acknowledgeSharedUnmanagedLayer: true,
        }, { context, confirmedWrite: true });
        expect(result.ok && result.data.warning).toMatch(/attributes.*ribbons.*forms/i);
    });

    it("reports ambiguous writes without suggesting an automatic retry", async () => {
        dvMock.mockRejectedValue(new Error("private response"));
        const result = await runCommand("solution.component.publish", {
            kind: "webresource", identifier: id, acknowledgeSharedUnmanagedLayer: true,
        }, { context, confirmedWrite: true });
        expect(result).toMatchObject({ ok: false, code: "WRITE_RESULT_UNCERTAIN" });
        expect(JSON.stringify(result)).not.toContain("private response");
    });

    it("preserves deterministic Dataverse rejection", async () => {
        dvMock.mockRejectedValue(new OperatorError("DATAVERSE_HTTP_400", "private response"));
        const result = await runCommand("solution.component.publish", {
            kind: "webresource", identifier: id, acknowledgeSharedUnmanagedLayer: true,
        }, { context, confirmedWrite: true });
        expect(result).toMatchObject({ ok: false, code: "DATAVERSE_HTTP_400" });
        expect(JSON.stringify(result)).not.toContain("private response");
    });
});
