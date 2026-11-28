import { parseGuid } from "../core/identifiers.js";
export interface Filter {
    field: string;
    op: "eq" | "contains";
    value: string | number | boolean;
}
export function guid(value: string): string {
    return parseGuid(value);
}
export function literal(value: string | number | boolean): string {
    if (typeof value === "string") {
        return `'${value.replace(/'/g, "''")}'`;
    }
    return String(value);
}
function isGuidField(field: string): boolean {
    return field.endsWith("id") ||
        field.endsWith("_id_value") ||
        field === "_solutionid_value";
}
function buildSingleFilter(filter: Filter, allowedFields: Set<string>): string {
    if (!allowedFields.has(filter.field)) {
        throw new Error(`Filter field '${filter.field}' is not allowed.`);
    }
    if (filter.op === "contains") {
        if (typeof filter.value !== "string") {
            throw new Error("contains requires a string.");
        }
        return `contains(${filter.field},${literal(filter.value)})`;
    }
    const value = typeof filter.value === "string" && isGuidField(filter.field)
        ? guid(filter.value)
        : literal(filter.value);
    return `${filter.field} eq ${value}`;
}
export function buildFilter(filters: Filter[], allowedFields: Set<string>): string {
    return filters
        .map((filter) => buildSingleFilter(filter, allowedFields))
        .join(" and ");
}
export function envFilters(allowedFields: Set<string>): Filter[] {
    const filters: Filter[] = [];
    for (const [key, value] of Object.entries(process.env)) {
        if (!key.startsWith("WHERE_") || !value) {
            continue;
        }
        const raw = key.slice("WHERE_".length).toLowerCase();
        const contains = raw.endsWith("_contains");
        const field = contains
            ? raw.slice(0, -"_contains".length)
            : raw;
        filters.push({
            field,
            op: contains ? "contains" : "eq",
            value,
        });
    }
    for (const filter of filters) {
        if (!allowedFields.has(filter.field)) {
            throw new Error(`Unsupported WHERE field '${filter.field}'. Allowed: ${[
                ...allowedFields,
            ].join(", ")}`);
        }
    }
    return filters;
}