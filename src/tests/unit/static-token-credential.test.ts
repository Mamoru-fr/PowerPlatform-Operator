import { describe, expect, it } from "vitest";
import { StaticTokenCredential } from "../../lib/auth/static-token-credential.js";

function fakeJwt(claims: Record<string, unknown>): string {
    const encode = (value: object): string =>
        Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${encode({ alg: "none" })}.${encode(claims)}.signature`;
}

describe("StaticTokenCredential (Phase M — D7 delegated auth)", () => {
    it("returns the exact token with expiresOn derived from the exp claim", async () => {
        const expSeconds = Math.floor(Date.now() / 1000) + 3600;
        const credential = new StaticTokenCredential(fakeJwt({ exp: expSeconds, upn: "a@b.com" }));
        const token = await credential.getToken("https://example.com/.default");
        expect(token.token).toContain(".");
        expect(token.expiresOnTimestamp).toBe(expSeconds * 1000);
    });

    it("rejects a token without an exp claim (strict — no silent default)", () => {
        expect(() => new StaticTokenCredential(fakeJwt({ upn: "a@b.com" }))).toThrow(/exp/);
    });

    it("rejects a non-JWT token", () => {
        expect(() => new StaticTokenCredential("not-a-jwt")).toThrow(/JWT/);
    });
});
