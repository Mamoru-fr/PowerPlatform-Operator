import type { AccessToken, TokenCredential, } from "@azure/identity";
export interface TokenProvider {
    getToken(scope: string): Promise<AccessToken>;
    clearMemoryCache(): void;
}
export interface CachedTokenProviderOptions {
    refreshMarginMs?: number;
}
const DEFAULT_REFRESH_MARGIN_MS = 5 * 60 * 1000;
function isAuthDebugEnabled(): boolean {
    return process.env.AUTH_DEBUG === "YES";
}
function authDebug(message: string): void {
    if (!isAuthDebugEnabled()) {
        return;
    }
    console.log(`[auth ${new Date().toISOString()}] ${message}`);
}
function formatDuration(startedAt: number): string {
    return `${Date.now() - startedAt} ms`;
}
export class CachedTokenProvider implements TokenProvider {
    private cachedToken: AccessToken | null = null;
    private pendingRequests = new Map<string, Promise<AccessToken>>();
    private readonly refreshMarginMs: number;
    constructor(private readonly credential: TokenCredential, options: CachedTokenProviderOptions = {}) {
        this.refreshMarginMs =
            options.refreshMarginMs ?? DEFAULT_REFRESH_MARGIN_MS;
    }
    async getToken(scope: string): Promise<AccessToken> {
        const requestedAt = Date.now();
        authDebug(`token requested for scope '${scope}'`);
        if (this.isReusable(this.cachedToken)) {
            authDebug(`memory cache hit after ${formatDuration(requestedAt)}`);
            return this.cachedToken;
        }
        const pendingRequest = this.pendingRequests.get(scope);
        if (pendingRequest) {
            authDebug("joining existing in-flight token acquisition");
            const token = await pendingRequest;
            authDebug(`in-flight token received after ${formatDuration(requestedAt)}`);
            return token;
        }
        authDebug("starting credential.getToken() acquisition");
        const request = this.acquireToken(scope);
        this.pendingRequests.set(scope, request);
        try {
            const token = await request;
            this.cachedToken = token;
            authDebug(`token acquired after ${formatDuration(requestedAt)}; ` +
                `expires at ${new Date(token.expiresOnTimestamp).toISOString()}`);
            return token;
        }
        catch (error) {
            authDebug(`token acquisition failed after ${formatDuration(requestedAt)}`);
            throw error;
        }
        finally {
            this.pendingRequests.delete(scope);
        }
    }
    clearMemoryCache(): void {
        this.cachedToken = null;
        this.pendingRequests.clear();
        authDebug("in-memory token cache cleared");
    }
    private async acquireToken(scope: string): Promise<AccessToken> {
        const credentialStartedAt = Date.now();
        authDebug("entering InteractiveBrowserCredential.getToken()");
        const token = await this.credential.getToken(scope);
        authDebug(`InteractiveBrowserCredential.getToken() returned after ` +
            formatDuration(credentialStartedAt));
        if (!token) {
            throw new Error("No Entra ID access token returned.");
        }
        return token;
    }
    private isReusable(token: AccessToken | null): token is AccessToken {
        if (!token) {
            return false;
        }
        return token.expiresOnTimestamp - Date.now() > this.refreshMarginMs;
    }
}