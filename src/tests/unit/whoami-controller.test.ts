import { afterEach, describe, expect, it, vi } from "vitest";
import { whoamiCommand } from "../../application/controllers/whoami.js";
import type { ApplicationContext } from "../../application/context.js";
import type { AccessToken } from "@azure/identity";

function fakeJwt(claims: Record<string, unknown>): string {
    const encode = (value: object): string =>
        Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${encode({ alg: "none" })}.${encode(claims)}.signature`;
}

function fakeContext(token: string): ApplicationContext {
    const accessToken: AccessToken = { token, expiresOnTimestamp: Date.now() + 3_600_000 };
    return {
        auth: {
            tokenProvider: {
                async getToken(): Promise<AccessToken> {
                    return accessToken;
                },
                clearMemoryCache(): void { /* no-op */ },
            },
        },
    };
}

describe("operator.whoami controller", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("describes the authenticated account from the context token provider", async () => {
        vi.stubEnv("DATAVERSE_URL", "https://example.crm.dynamics.com");
        const token = fakeJwt({
            upn: "test-user-1@example.com",
            name: "Example User",
            tid: "00000000-0000-4000-8000-000000000005",
            oid: "11111111-2222-3333-4444-555555555555",
        });
        const account = await whoamiCommand.execute(undefined, fakeContext(token));
        expect(account.identifier).toBe("test-user-1@example.com");
        expect(account.displayName).toBe("Example User");
        expect(account.tenantId).toBe("00000000-0000-4000-8000-000000000005");
        expect(account.objectId).toBe("11111111-2222-3333-4444-555555555555");
    });

    it("is a READ command (no confirmation needed)", () => {
        expect(whoamiCommand.effect).toBe("READ");
    });
});
