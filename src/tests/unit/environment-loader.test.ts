import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

const readFile = vi.hoisted(() => vi.fn());
vi.mock("node:fs", () => ({ readFileSync: readFile }));

const envFilePath = fileURLToPath(new URL("../../../.env", import.meta.url));

describe("optional .env loading", () => {
    beforeEach(() => {
        vi.resetModules();
        readFile.mockReset();
        for (const name of ["DATAVERSE_URL", "SOLUTION_ID", "TEST_FLOW_ID", "CONFIRM_WRITE", "DONOR_SOURCE"]) {
            vi.stubEnv(name, undefined);
        }
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("loads the Dataverse target and solution identifiers, not confirmations or other variables", async () => {
        readFile.mockReturnValue('DATAVERSE_URL=https://test.crm.dynamics.com\nSOLUTION_ID="dummy solution"\nTEST_FLOW_ID=dummy-flow\nCONFIRM_WRITE=YES\nDONOR_SOURCE=local\n');
        const environment = await import("../../lib/core/environment.js");

        expect(readFile).toHaveBeenCalledWith(envFilePath, "utf8");
        expect(environment.getRequiredEnvironmentValue("DATAVERSE_URL")).toBe("https://test.crm.dynamics.com");
        expect(environment.getOptionalEnvironmentValue("SOLUTION_ID")).toBe("dummy solution");
        expect(environment.getRequiredEnvironmentValue("TEST_FLOW_ID")).toBe("dummy-flow");
        expect(process.env.CONFIRM_WRITE).toBeUndefined();
        expect(process.env.DONOR_SOURCE).toBeUndefined();
        expect(environment.getOptionalEnvironmentValue("DONOR_SOURCE")).toBeUndefined();
    });

    it("does not allow .env to satisfy a write confirmation", async () => {
        readFile.mockReturnValue("CONFIRM_WRITE=YES\n");
        const environment = await import("../../lib/core/environment.js");

        expect(process.env.CONFIRM_WRITE).toBeUndefined();
        expect(() => environment.requireEnvironmentConfirmation("CONFIRM_WRITE")).toThrow("Set CONFIRM_WRITE=YES.");
    });

    it("keeps process values, including an explicitly empty value", async () => {
        vi.stubEnv("DATAVERSE_URL", "https://process.crm.dynamics.com");
        vi.stubEnv("SOLUTION_ID", "process-value");
        vi.stubEnv("TEST_FLOW_ID", "");
        vi.stubEnv("CONFIRM_WRITE", "NO");
        readFile.mockReturnValue("DATAVERSE_URL=https://file.crm.dynamics.com\nSOLUTION_ID=file-value\nTEST_FLOW_ID=file-flow\nCONFIRM_WRITE=YES\n");
        const environment = await import("../../lib/core/environment.js");

        expect(environment.getRequiredEnvironmentValue("DATAVERSE_URL")).toBe("https://process.crm.dynamics.com");
        expect(environment.getOptionalEnvironmentValue("SOLUTION_ID")).toBe("process-value");
        expect(environment.getOptionalEnvironmentValue("TEST_FLOW_ID")).toBeUndefined();
        expect(() => environment.requireEnvironmentConfirmation("CONFIRM_WRITE")).toThrow("Set CONFIRM_WRITE=YES.");
    });

    it("continues reading other variables and confirmations from the process", async () => {
        vi.stubEnv("DONOR_SOURCE", "process-source");
        vi.stubEnv("CONFIRM_WRITE", "YES");
        readFile.mockReturnValue("DONOR_SOURCE=file-source\nCONFIRM_WRITE=NO\n");
        const environment = await import("../../lib/core/environment.js");

        expect(environment.getRequiredEnvironmentValue("DONOR_SOURCE")).toBe("process-source");
        expect(() => environment.requireEnvironmentConfirmation("CONFIRM_WRITE")).not.toThrow();
    });

    it("accepts an absent file and preserves missing-value errors", async () => {
        readFile.mockImplementation(() => {
            throw Object.assign(new Error("not found"), { code: "ENOENT" });
        });
        const environment = await import("../../lib/core/environment.js");

        expect(environment.getOptionalEnvironmentValue("SOLUTION_ID")).toBeUndefined();
        expect(() => environment.getRequiredEnvironmentValue("TEST_FLOW_ID")).toThrow("Missing TEST_FLOW_ID.");
        expect(() => environment.requireEnvironmentConfirmation("CONFIRM_WRITE")).toThrow("Set CONFIRM_WRITE=YES.");
    });

    it("propagates other file read errors", async () => {
        const error = Object.assign(new Error("access denied"), { code: "EACCES" });
        readFile.mockImplementation(() => { throw error; });

        await expect(import("../../lib/core/environment.js")).rejects.toBe(error);
    });
});
