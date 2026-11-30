import { getTokenProvider } from "../auth/service.js";
import type { TokenProvider } from "../auth/token-provider.js";
import { config } from "../core/config.js";

export interface DvResult<T> {
    status: number;
    etag: string | null;
    body: T;
}

/**
 * Options d'un appel Dataverse.
 *
 * `tokenProvider` est la couture d'injection D7 : le broker de session
 * (interface UI) ou un test fournit le provider ; sans injection, le client
 * résout son propre provider UNE FOIS par exécution (process), jamais
 * persisté (D7).
 */
export interface DvCallOptions {
    tokenProvider?: TokenProvider;
}

function getDataverseScope(): string {
    return `${config.baseUrl}/.default`;
}

function getDataverseUrl(path: string): string {
    return `${config.baseUrl}/api/data/v9.2/${path}`;
}

function createHeaders(init: RequestInit, accessToken: string): HeadersInit {
    return {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        ...(init.body
            ? { "Content-Type": "application/json" }
            : {}),
        ...init.headers,
    };
}

async function parseResponseBody<T>(response: Response): Promise<T> {
    const text = await response.text();
    if (!response.ok) {
        throw new Error(`Dataverse ${response.status}: ${text}`);
    }
    return (text
        ? JSON.parse(text)
        : null) as T;
}

// in-memory only, one resolution per execution — never on disk (decision D7)
let executionTokenProvider: TokenProvider | null = null;

function resolveExecutionTokenProvider(): TokenProvider {
    if (!executionTokenProvider) {
        executionTokenProvider = getTokenProvider();
    }
    return executionTokenProvider;
}

/** Exécution suivante (tests, broker) : le provider sera résolu à nouveau. */
export function resetDataverseTokenProvider(): void {
    executionTokenProvider = null;
}

export async function dv<T = unknown>(path: string, init: RequestInit = {}, options: DvCallOptions = {}): Promise<DvResult<T>> {
    const tokenProvider = options.tokenProvider ?? resolveExecutionTokenProvider();
    const token = await tokenProvider.getToken(getDataverseScope());
    const response = await fetch(getDataverseUrl(path), {
        ...init,
        headers: createHeaders(init, token.token),
    });
    return {
        status: response.status,
        etag: response.headers.get("etag"),
        body: await parseResponseBody<T>(response),
    };
}
