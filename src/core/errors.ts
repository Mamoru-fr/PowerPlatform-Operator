export class OperatorError extends Error {
    constructor(public readonly code: string, message: string, public readonly details?: Record<string, unknown>) {
        super(message);
        this.name = "OperatorError";
    }
}
export function getErrorMessage(error: unknown): string {
    return error instanceof Error
        ? error.message
        : String(error);
}