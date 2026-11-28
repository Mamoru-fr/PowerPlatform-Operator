import type { TokenCredential } from "@azure/identity";
import { resolveCredential } from "./identity.js";

/**
 * Backward-compatible entry point.
 *
 * Every call resolves a FRESH credential (decision D7): nothing is cached
 * at module level, nothing is persisted to disk. The single implementation
 * point for all credential construction lives in identity.ts.
 */
export function getCredential(): TokenCredential {
    return resolveCredential();
}
