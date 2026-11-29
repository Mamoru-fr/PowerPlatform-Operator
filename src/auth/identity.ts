import { InteractiveBrowserCredential, type TokenCredential } from "@azure/identity";
import { resolveCiCredential } from "./ci-credential.js";

/**
 * Identity service — decision D7 (PROJET.md).
 *
 * Every command execution requires an authentication. Two modes:
 *
 *  - DIRECT: no injected credential -> an InteractiveBrowserCredential is
 *    created for THIS execution. Nothing is persisted to disk, and no
 *    credential is shared across executions.
 *
 *  - DELEGATED: the caller (the web UI session, a CI service principal,
 *    or a test) injects its own TokenCredential and it is used as-is.
 *
 * Commands and services never know which mode is active: they call
 * resolveCredential() and receive a ready credential.
 */
const BROWSER_REDIRECT_URI = "http://localhost:8400";

export interface IdentityOptions {
    credential?: TokenCredential;
}

export function resolveCredential(options: IdentityOptions = {}): TokenCredential {
    if (options.credential) {
        return options.credential;
    }
    // CI delegated mode (D7): GitHub secrets -> fresh token per execution.
    const ciCredential = resolveCiCredential();
    if (ciCredential) {
        return ciCredential;
    }
    // Broker-injected access token (CI single-exchange step, future UI session):
    // the broker already did the exchange; use the token as-is, no network.
    const injectedAccessToken = process.env.OPERATOR_ACCESS_TOKEN?.trim();
    if (injectedAccessToken) {
        return {
            getToken: async () => ({
                token: injectedAccessToken,
                expiresOnTimestamp: Date.now() + 3600_000,
            }),
        };
    }
    return new InteractiveBrowserCredential({
        redirectUri: BROWSER_REDIRECT_URI,
    });
}

export interface AccessTokenClaims {
    [claim: string]: unknown;
}

export function decodeAccessTokenClaims(token: string): AccessTokenClaims {
    const segments = token.split(".");
    if (segments.length < 2) {
        throw new Error("AUTH_TOKEN_MALFORMED: the access token is not a JWT.");
    }
    const payload = Buffer.from(segments[1], "base64url").toString("utf8");
    try {
        const claims = JSON.parse(payload) as AccessTokenClaims;
        if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
            throw new Error("not a claims object");
        }
        return claims;
    } catch {
        throw new Error("AUTH_TOKEN_MALFORMED: the access token payload is not valid JSON.");
    }
}

export interface AuthenticatedAccount {
    identifier: string;
    displayName: string;
    tenantId: string | undefined;
    objectId: string | undefined;
}

/**
 * Human-readable summary of the authenticated account for `operator whoami`.
 * Entra access tokens may carry different claim names (upn, unique_name,
 * appid...) depending on the audience; pick the most informative one.
 */
export function describeAccount(claims: AccessTokenClaims): AuthenticatedAccount {
    const identifier = [claims.upn, claims.unique_name, claims.preferred_username, claims.app_displayname, claims.appid]
        .filter((value): value is string => typeof value === "string" && value.length > 0)[0] ?? "unknown";
    const displayName = typeof claims.name === "string" && claims.name.length > 0 ? claims.name : identifier;
    return {
        identifier,
        displayName,
        tenantId: typeof claims.tid === "string" ? claims.tid : undefined,
        objectId: typeof claims.oid === "string" ? claims.oid : typeof claims.sub === "string" ? claims.sub : undefined,
    };
}
