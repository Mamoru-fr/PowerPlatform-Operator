import { isGuid } from "./identifiers.js";

/**
 * Jupiter core — utility brick ("fields").
 *
 * Single home for every format predicate and required-field helper shared by
 * ALL bricks (Power Automate, Dataverse, Power Apps, Power Pages, ...).
 * Rule: a format check is written ONCE here, never re-implemented per brick.
 * Pure functions only — no I/O, no brick-specific logic.
 */

// Re-exported so bricks import every predicate from this one module.
export { isGuid };

/** True for a non-empty, non-whitespace-only string. */
export function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

/** True for an integer within [min, max] inclusive. Strict: rejects numeric strings. */
export function isIntegerInRange(value: unknown, min: number, max: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** True for a string exactly listed in `allowed` (case-sensitive). */
export function isOneOf<TValue extends string>(value: unknown, allowed: readonly TValue[]): value is TValue {
    return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

/**
 * Required-field helpers. `kind` defaults to "Node"; bricks pass their own
 * label (e.g. "Dataverse node") so error messages stay stable per family.
 */
export function requireStringField(value: unknown, field: string, owner: string, kind = "Node"): string {
    if (!isNonEmptyString(value)) {
        throw new Error(`${kind} '${owner}' requires non-empty string config.${field}.`);
    }
    return value;
}

export function requireValueField(value: unknown, field: string, owner: string, kind = "Node"): unknown {
    if (value === undefined || value === null || value === "") {
        throw new Error(`${kind} '${owner}' requires config.${field}.`);
    }
    return value;
}

export function requireRecordField(value: unknown, field: string, owner: string, kind = "Node"): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`${kind} '${owner}' requires object config.${field}.`);
    }
    return value as Record<string, unknown>;
}
