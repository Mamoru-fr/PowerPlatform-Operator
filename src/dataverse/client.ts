import { getApplicationContext } from "../application/context.js";
import { config } from "../config.js";
export interface DvResult<T> {
    status: number;
    etag: string | null;
    body: T;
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
        ...(init.headers ?? {}),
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
export async function dv<T = unknown>(path: string, init: RequestInit = {}): Promise<DvResult<T>> {
    const context = getApplicationContext();
    const token = await context.auth.tokenProvider.getToken(getDataverseScope());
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