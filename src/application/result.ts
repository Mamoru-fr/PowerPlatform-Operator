import { ERROR_CATALOG, explainIssue, OperatorError } from "../lib/core/errors.js";

/**
 * D9.1 — the single contract every command answers with.
 * Success carries data; failure carries a catalog code, a human message,
 * an optional suggestion and optional structured details.
 */
export type CommandResult<T> =
    | { ok: true; data: T }
    | {
        ok: false;
        code: string;
        message: string;
        suggestion?: string;
        details?: Record<string, unknown>;
    };

export function commandOk<T>(data: T): CommandResult<T> {
    return { ok: true, data };
}

export function commandFailure(
    code: string,
    message?: string,
    details?: Record<string, unknown>,
): CommandResult<never> {
    if (ERROR_CATALOG[code] !== undefined) {
        const explained = explainIssue(code);
        return {
            ok: false,
            code,
            message: message ?? explained.message,
            suggestion: explained.suggestion,
            details,
        };
    }
    return { ok: false, code, message: message ?? `Command failed (${code}).`, details };
}

export function toCommandResult(error: unknown): CommandResult<never> {
    if (error instanceof OperatorError) {
        if (ERROR_CATALOG[error.code] !== undefined) {
            const explained = explainIssue(error.code);
            return {
                ok: false,
                code: error.code,
                message: explained.message,
                suggestion: explained.suggestion,
                details: error.details,
            };
        }
        return { ok: false, code: error.code, message: error.message, details: error.details };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "UNEXPECTED_ERROR", message };
}
