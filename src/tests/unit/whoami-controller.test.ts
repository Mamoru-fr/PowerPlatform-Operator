import { describe, expect, it } from "vitest";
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
    it("describes the authenticated account from the context token provider", async () => {
        const token = fakeJwt({
            upn: "alexis.santos@example.com",
            name: "Alexis Santos",
            tid: "088e9b00-ffd0-458e-bfa1-acf4c596d3cb",
            oid: "11111111-2222-3333-4444-555555555555",
        });
        const account = await whoamiCommand.execute(undefined, fakeContext(token));
        expect(account.identifier).toBe("alexis.santos@example.com");
        expect(account.displayName).toBe("Alexis Santos");
        expect(account.tenantId).toBe("088e9b00-ffd0-458e-bfa1-acf4c596d3cb");
        expect(account.objectId).toBe("11111111-2222-3333-4444-555555555555");
    });

    it("is a READ command (no confirmation needed)", () => {
        expect(whoamiCommand.effect).toBe("READ");
    });
});
