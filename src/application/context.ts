import type { TokenProvider } from "../auth/token-provider.js";
import { getTokenProvider } from "../auth/service.js";
export interface ApplicationContext {
    auth: {
        tokenProvider: TokenProvider;
    };
}
let applicationContext: ApplicationContext | null = null;
export function getApplicationContext(): ApplicationContext {
    if (!applicationContext) {
        applicationContext = {
            auth: {
                tokenProvider: getTokenProvider(),
            },
        };
    }
    return applicationContext;
}