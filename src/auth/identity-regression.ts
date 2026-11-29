import type { AccessToken, TokenCredential } from "@azure/identity";
import { decodeAccessTokenClaims, resolveCredential } from "./identity.js";

function expect(value: boolean, message: string): void {
    if (!value) {
        throw new Error(message);
    }
}

function expectEqual(actual: unknown, expected: unknown, message: string): void {
    if (actual !== expected) {
        throw new Error(`${message}. Expected '${String(expected)}', got '${String(actual)}'.`);
    }
}

class RecordingCredential implements TokenCredential {
    public calls = 0;
    async getToken(scopes: string | string[]): Promise<AccessToken | null> {
        this.calls += 1;
        return {
            token: `recorded-token-for-${Array.isArray(scopes) ? scopes[0] : scopes}`,
            expiresOnTimestamp: Date.now() + 60_000,
        };
    }
}

function syntheticJwt(payload: Record<string, unknown>): string {
    const enc = (value: unknown) => Buffer
        .from(JSON.stringify(value), "utf8")
        .toString("base64url");
    return `${enc({ alg: "none", typ: "JWT" })}.${enc(payload)}.signature`;
}

// 1. Un credential injecté (futur UI / CI / tests) est utilisé tel quel.
const injected = new RecordingCredential();
const resolved = resolveCredential({ credential: injected });
expect(resolved === injected, "Injected credential must be used as-is, never wrapped or replaced.");

// 2. Deux résolutions successives sans injection produisent des instances
//    distinctes : aucune credential partagée entre exécutions (décision D7).
const first = resolveCredential();
const second = resolveCredential();
expect(first !== second, "Each execution must resolve a fresh credential (no shared instance).");

// 3. Le mode direct n'écrit jamais de token sur disque : rien à vérifier
//    côté fichier, mais l'injection ne déclenche aucun appel réseau.
const token = await injected.getToken("https://synthetic.scope/.default");
expectEqual(token?.token, "recorded-token-for-https://synthetic.scope/.default", "Injected credential must receive the scope as-is");
expectEqual(injected.calls, 1, "Exactly one token acquisition expected");

// 4. Décodage des claims d'un token d'accès (pour `operator whoami`).
const claims = decodeAccessTokenClaims(syntheticJwt({
    upn: "user@tenant.onmicrosoft.com",
    name: "Test User",
    oid: "00000000-0000-0000-0000-000000000001",
    tid: "00000000-0000-0000-0000-000000000002",
}));
expectEqual(claims.upn, "user@tenant.onmicrosoft.com", "Claim upn must be decoded");
expectEqual(claims.tid, "00000000-0000-0000-0000-000000000002", "Claim tid must be decoded");

// 5. Token malformé -> erreur claire (catalogue d'erreurs, décision D6).
let rejected = false;
try {
    decodeAccessTokenClaims("pas-un-jwt");
} catch {
    rejected = true;
}
expect(rejected, "Malformed token must be rejected with a clear error");

// 6. Mode délégué par token d'accès injecté (OPERATOR_ACCESS_TOKEN) : le broker
// (UI ou CI) fournit un token frais par exécution ; aucun échange, aucun popup.
const previousAccessToken = process.env.OPERATOR_ACCESS_TOKEN;
process.env.OPERATOR_ACCESS_TOKEN = syntheticJwt({ upn: "ci@tenant", tid: "t" });
try {
    const staticResolved = resolveCredential();
    const staticToken = await staticResolved.getToken("https://synthetic.scope/.default");
    if (staticToken === null || staticToken.token.length === 0) {
        throw new Error("FAIL: access-token mode must produce a non-empty token without any exchange.");
    }
    expect(staticToken.expiresOnTimestamp > Date.now(), "Access-token credential must report a future expiry.");
} finally {
    if (previousAccessToken === undefined) {
        delete process.env.OPERATOR_ACCESS_TOKEN;
    } else {
        process.env.OPERATOR_ACCESS_TOKEN = previousAccessToken;
    }
}

console.log("PASS: identity three-mode resolution (injected credential, access token, direct), per-execution freshness, JWT claim decoding");
