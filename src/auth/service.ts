import type { TokenCredential } from "@azure/identity";
import { resolveCredential } from "./identity.js";
import { CachedTokenProvider, type TokenProvider, } from "./token-provider.js";

/**
 * Token provider for one command execution.
 *
 * The credential is resolved once per execution (direct Azure
 * authentication, or delegated from the caller). The token itself may be
 * cached IN MEMORY for the duration of the execution only — never across
 * executions and never on disk (decision D7).
 */
export function getTokenProvider(credential?: TokenCredential): TokenProvider {
    return new CachedTokenProvider(resolveCredential({ credential }));
}
