export function getOptionalEnvironmentValue(name: string): string | undefined {
    const value = process.env[name]?.trim();
    return value || undefined;
}
export function getRequiredEnvironmentValue(name: string): string {
    const value = getOptionalEnvironmentValue(name);
    if (!value) {
        throw new Error(`Missing ${name}.`);
    }
    return value;
}
export function requireEnvironmentConfirmation(name: string, expectedValue = "YES"): void {
    if (process.env[name] !== expectedValue) {
        throw new Error(`Set ${name}=${expectedValue}.`);
    }
}