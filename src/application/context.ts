import type { TokenCredential } from "@azure/identity";
import type { TokenProvider } from "../lib/auth/token-provider.js";
import { getTokenProvider } from "../lib/auth/service.js";

export interface ApplicationContext {
    auth: {
        tokenProvider: TokenProvider;
    };
}

export interface ApplicationContextOptions {
    /**
     * Delegated credential (web UI session, CI service principal, tests).
     * Applied at context initialization only — a CLI execution initializes
     * the context exactly once per process (decision D7).
     */
    credential?: TokenCredential;
}

let applicationContext: ApplicationContext | null = null;

export function getApplicationContext(options: ApplicationContextOptions = {}): ApplicationContext {
    if (!applicationContext) {
        applicationContext = {
            auth: {
                tokenProvider: getTokenProvider(options.credential),
            },
        };
    }
    return applicationContext;
}

/** Test/reset hook: clears the process-level context. */
export function resetApplicationContext(): void {
    applicationContext = null;
}
