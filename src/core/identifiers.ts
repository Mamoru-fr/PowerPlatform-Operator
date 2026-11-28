export type Brand<TValue, TBrand extends string> = TValue & {
    readonly __brand: TBrand;
};
export type Guid = Brand<string, "Guid">;
export type FlowId = Brand<Guid, "FlowId">;
export type SolutionId = Brand<Guid, "SolutionId">;
const GUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export function isGuid(value: string): boolean {
    return GUID_PATTERN.test(value);
}
export function parseGuid(value: string): Guid {
    const normalized = value.trim().toLowerCase();
    if (!isGuid(normalized)) {
        throw new Error(`Invalid GUID: ${value}`);
    }
    return normalized as Guid;
}
export function parseFlowId(value: string): FlowId {
    return parseGuid(value) as FlowId;
}
export function parseSolutionId(value: string): SolutionId {
    return parseGuid(value) as SolutionId;
}