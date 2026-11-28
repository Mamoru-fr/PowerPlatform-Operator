/**
 * Semantic targets used while an expression has not yet been resolved to a
 * concrete iterator node.
 *
 * Keep these values behind helpers. Callers must not compare raw sentinel
 * strings because older exported IR documents may still contain `$current`.
 */
export const CURRENT_ITERATION_TARGET = "$iteration";
const LEGACY_CURRENT_ITERATION_TARGETS = new Set(["$current"]);
export function isCurrentIterationTarget(target: string): boolean {
    return (target === CURRENT_ITERATION_TARGET ||
        LEGACY_CURRENT_ITERATION_TARGETS.has(target));
}
export function normalizeIterationTarget(target: string): string {
    return isCurrentIterationTarget(target)
        ? CURRENT_ITERATION_TARGET
        : target;
}