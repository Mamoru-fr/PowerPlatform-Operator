import { getCredential } from "./credential.js";
import { CachedTokenProvider, type TokenProvider, } from "./token-provider.js";
let tokenProvider: TokenProvider | null = null;
export function getTokenProvider(): TokenProvider {
    if (!tokenProvider) {
        tokenProvider = new CachedTokenProvider(getCredential());
    }
    return tokenProvider;
}