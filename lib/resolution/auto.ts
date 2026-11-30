import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export type ResolutionMode = "AUTO" | "INTERACTIVE" | "EXPLICIT";
export interface ResourceResolutionOptions<T> {
    resourceName: string;
    candidates: T[];
    requestedId?: string;
    id: (candidate: T) => string;
    label: (candidate: T) => string;
}
function resolutionMode(): ResolutionMode {
    const value = (process.env.OPERATOR_RESOLUTION_MODE ?? "AUTO").trim().toUpperCase();
    if (value === "AUTO" || value === "INTERACTIVE" || value === "EXPLICIT") {
        return value;
    }
    throw new Error(`RESOLUTION_MODE_INVALID: OPERATOR_RESOLUTION_MODE must be AUTO, INTERACTIVE or EXPLICIT; got '${value}'.`);
}
function normalizedRequestedId(value?: string): string | undefined {
    const normalized = value?.trim();
    if (!normalized || normalized.toUpperCase() === "AUTO") {
        return undefined;
    }
    return normalized;
}
function ambiguousMessage<T>(options: ResourceResolutionOptions<T>): string {
    return `${options.resourceName.toUpperCase()}_AMBIGUOUS: ${options.candidates.length} candidates: ${options.candidates.map(options.id).join(", ")}.`;
}
async function promptForCandidate<T>(options: ResourceResolutionOptions<T>): Promise<T> {
    if (!input.isTTY || !output.isTTY) {
        throw new Error(`${ambiguousMessage(options)} Interactive selection is unavailable because stdin/stdout is not a TTY.`);
    }
    console.log(`Multiple ${options.resourceName} candidates are available:`);
    options.candidates.forEach((candidate, index) => {
        console.log(`  ${index + 1}. ${options.label(candidate)}`);
    });
    const rl = createInterface({ input, output });
    try {
        const answer = await rl.question(`Select ${options.resourceName} [1-${options.candidates.length}]: `);
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || index < 0 || index >= options.candidates.length) {
            throw new Error(`${options.resourceName.toUpperCase()}_SELECTION_INVALID: '${answer}' is not a valid selection.`);
        }
        return options.candidates[index];
    }
    finally {
        rl.close();
    }
}
export async function resolveResourceCandidate<T>(options: ResourceResolutionOptions<T>): Promise<T> {
    const mode = resolutionMode();
    const requestedId = normalizedRequestedId(options.requestedId);
    if (requestedId) {
        const selected = options.candidates.filter((candidate) => options.id(candidate) === requestedId);
        if (selected.length === 0) {
            throw new Error(`${options.resourceName.toUpperCase()}_NOT_FOUND: '${requestedId}' is not one of the available candidates.`);
        }
        if (selected.length > 1) {
            throw new Error(`${options.resourceName.toUpperCase()}_DUPLICATE_ID: '${requestedId}' matched ${selected.length} candidates.`);
        }
        return selected[0];
    }
    if (mode === "EXPLICIT") {
        throw new Error(`${options.resourceName.toUpperCase()}_EXPLICIT_REQUIRED: provide an explicit identifier in EXPLICIT mode.`);
    }
    if (options.candidates.length === 0) {
        throw new Error(`${options.resourceName.toUpperCase()}_NOT_FOUND: no candidate is available.`);
    }
    if (mode === "AUTO" && options.candidates.length === 1) {
        return options.candidates[0];
    }
    return promptForCandidate(options);
}