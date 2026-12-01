import type { AccessToken, GetTokenOptions, TokenCredential } from "@azure/identity";
import { decodeAccessTokenClaims } from "./identity.js";

/**
 * Phase M tranche 3 — D7 en mode délégué : le client MCP (ou l'UI) fournit
 * le token d'accès ; le serveur ne le persiste jamais (mémoire du processus
 * uniquement) et n'ouvre aucun popup. L'expiration vient du claim `exp` du
 * JWT — strict : sans exp, refus (pas d'expiration silencieuse par défaut).
 */
export class StaticTokenCredential implements TokenCredential {
    private readonly expiresOnTimestamp: number;

    constructor(private readonly token: string) {
        const claims = decodeAccessTokenClaims(token);
        const exp = claims["exp"];
        if (typeof exp !== "number" || !Number.isFinite(exp) || exp <= 0) {
            throw new Error("AUTH_TOKEN_MALFORMED: the delegated token has no usable 'exp' claim.");
        }
        this.expiresOnTimestamp = exp * 1000;
    }

    async getToken(_scope: string, _options?: GetTokenOptions): Promise<AccessToken> {
        return { token: this.token, expiresOnTimestamp: this.expiresOnTimestamp };
    }
}
