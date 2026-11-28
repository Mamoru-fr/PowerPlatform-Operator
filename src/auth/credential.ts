import { InteractiveBrowserCredential, type TokenCredential, } from "@azure/identity";
const REDIRECT_URI = "http://localhost:8400";
let credential: TokenCredential | null = null;
export function getCredential(): TokenCredential {
    if (!credential) {
        credential = new InteractiveBrowserCredential({
            redirectUri: REDIRECT_URI,
        });
    }
    return credential;
}