import type { SemanticPatch } from "../flows/patcher.js";
export type Risk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export function classify(patch: SemanticPatch): Risk {
    return patch.kind === "updateActionInput" ? "LOW" : "HIGH";
}