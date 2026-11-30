import { OperatorError } from "../lib/core/errors.js";
import type { CommandEffect } from "./command.js";
export interface CommandPolicyInput {
    effect: CommandEffect;
    confirmedWrite?: boolean;
    confirmedCritical?: boolean;
}
export function assertCommandPolicy(input: CommandPolicyInput): void {
    if (input.effect === "READ") {
        return;
    }
    if (!input.confirmedWrite) {
        throw new OperatorError("WRITE_CONFIRMATION_REQUIRED", "This command requires explicit write confirmation.");
    }
    if (input.effect === "CRITICAL" &&
        !input.confirmedCritical) {
        throw new OperatorError("CRITICAL_CONFIRMATION_REQUIRED", "This command requires explicit critical-operation confirmation.");
    }
}