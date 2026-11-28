const SECRET_QUERY_KEYS = new Set(["sig", "signature", "token", "access_token", "apikey", "api_key", "code", "key"]);
function mask(value: string): string {
    if (value.length <= 8) return "*".repeat(Math.max(4, value.length));
    const visible = Math.min(4, Math.floor(value.length / 4));
    return `${value.slice(0, visible)}${"*".repeat(Math.max(8, value.length - visible * 2))}${value.slice(-visible)}`;
}
function redactUrl(value: string): string {
    try {
        const url = new URL(value);
        for (const key of [...url.searchParams.keys()]) {
            if (SECRET_QUERY_KEYS.has(key.toLowerCase())) {
                url.searchParams.set(key, mask(url.searchParams.get(key) ?? ""));
            }
        }
        return url.toString();
    } catch {
        return value.replace(/([?&](?:sig|signature|token|access_token|apikey|api_key|code|key)=)([^&\s]+)/gi, (_, prefix: string, secret: string) => `${prefix}${mask(secret)}`);
    }
}
export function redactSensitiveString(value: string): string {
    const urlRedacted = redactUrl(value);
    if (/bearer\s+/i.test(urlRedacted)) {
        return urlRedacted.replace(/(bearer\s+)([^\s]+)/gi, (_, prefix: string, secret: string) => `${prefix}${mask(secret)}`);
    }
    return urlRedacted;
}
export function redactForConsole<T>(value: T): T {
    if (typeof value === "string") return redactSensitiveString(value) as T;
    if (Array.isArray(value)) return value.map(redactForConsole) as T;
    if (value && typeof value === "object") {
        const output: Record<string, unknown> = {};
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            if (/password|secret|token|signature|authorization/i.test(key) && typeof item === "string") output[key] = mask(item);
            else output[key] = redactForConsole(item);
        }
        return output as T;
    }
    return value;
}
export function partiallyMask(value: string): string {
    return mask(value);
}
const SENSITIVE_ARTIFACT_KEYS = new Set([
    "connectionName",
    "connectionId",
    "id",
    "dataset",
    "table",
]);
export function redactForArtifact<T>(value: T, parentKey = ""): T {
    if (typeof value === "string") {
        if (SENSITIVE_ARTIFACT_KEYS.has(parentKey)) {
            return mask(value) as T;
        }
        return redactSensitiveString(value) as T;
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactForArtifact(item, parentKey)) as T;
    }
    if (value && typeof value === "object") {
        const output: Record<string, unknown> = {};
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            output[key] = redactForArtifact(item, key);
        }
        return output as T;
    }
    return value;
}