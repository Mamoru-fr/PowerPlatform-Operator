import { readFileSync } from "node:fs";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

// Le client Dataverse ne doit plus connaître le module application (cycle C1,
// plan M1 §3.2) : l'auth arrive par injection ou par résolution D7 par
// exécution — jamais via application/context.
const clientSource = readFileSync("src/lib/dataverse/client.ts", "utf8");

// Mock du service d'auth : compte les résolutions, jamais de popup.
const getTokenProviderMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/auth/service.js", () => ({
    getTokenProvider: (...args: unknown[]) => getTokenProviderMock(...args),
}));

function jsonResponse(body: unknown, init: { status?: number; etag?: string } = {}): Response {
    return {
        ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
        status: init.status ?? 200,
        headers: { get: () => init.etag ?? null },
        text: async () => JSON.stringify(body),
    } as unknown as Response;
}

function fakeProvider(calls: { count: number }) {
    return {
        getToken: async () => {
            calls.count += 1;
            return { token: `fake-token-${calls.count}`, expiresOnTimestamp: Date.now() + 60_000 };
        },
        clearMemoryCache: () => undefined,
    };
}

interface DvProbeBody {
    ok: boolean;
}

describe("dataverse/client — injection du credential (M2-a, couture D7)", () => {
    beforeEach(async () => {
        vi.resetModules();
        getTokenProviderMock.mockReset();
        vi.stubEnv("DATAVERSE_URL", "https://example.crm.dynamics.com");
        await import("../../lib/core/environment.js");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each([undefined, "", "   "])("refuse a missing or blank Dataverse URL (%s)", async (url) => {
        vi.stubEnv("DATAVERSE_URL", url);
        const { config } = await import("../../lib/core/config.js");

        expect(config.outputDir).toBeTruthy();
        expect(() => config.baseUrl).toThrow("Missing DATAVERSE_URL.");
    });

    it("normalizes the configured Dataverse URL", async () => {
        vi.stubEnv("DATAVERSE_URL", " https://example.crm.dynamics.com/ ");
        const { config } = await import("../../lib/core/config.js");

        expect(config.baseUrl).toBe("https://example.crm.dynamics.com");
    });

    it("n'importe plus le module application (cycle C1 cassé)", () => {
        expect(clientSource).not.toMatch(/from\s+["'][^"']*application\//);
        expect(clientSource).not.toContain("getApplicationContext");
    });

    it("dv() utilise le tokenProvider injecté sans résolution implicite", async () => {
        const { dv } = await import("../../lib/dataverse/client.js");
        const calls = { count: 0 };
        const fetchSpy = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
        vi.stubGlobal("fetch", fetchSpy);

        const provider = fakeProvider(calls);
        const result = await dv<DvProbeBody>("accounts(1)", {}, { tokenProvider: provider });

        expect(result.body.ok).toBe(true);
        expect(result.status).toBe(200);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const requestInit = fetchSpy.mock.calls[0][1] as RequestInit;
        expect(requestInit.headers).toMatchObject({ Authorization: "Bearer fake-token-1" });
        expect(getTokenProviderMock).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
    });

    it("D7 : sans injection, le provider est résolu une fois par exécution", async () => {
        let resolutions = 0;
        getTokenProviderMock.mockImplementation(() => {
            resolutions += 1;
            return fakeProvider({ count: 0 });
        });
        const { dv, resetDataverseTokenProvider } = await import("../../lib/dataverse/client.js");
        const fetchSpy = vi.fn().mockResolvedValue(jsonResponse({}));
        vi.stubGlobal("fetch", fetchSpy);

        await dv("a");
        await dv("b");
        await dv("c");
        expect(resolutions).toBe(1);
        expect(fetchSpy).toHaveBeenCalledTimes(3);

        resetDataverseTokenProvider();
        await dv("d");
        expect(resolutions).toBe(2);
        vi.unstubAllGlobals();
    });
});
