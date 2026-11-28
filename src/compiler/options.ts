import type { PowerAutomateHost } from "../power-automate/model.js";
export interface CompilerOptions {
    dataverseConnectionReferenceName?: string;
    dataverseConnectionReference?: Record<string, unknown>;
    dataverseHostTemplate?: PowerAutomateHost;
}
let runtimeCompilerOptions: CompilerOptions = {};
export function setRuntimeCompilerOptions(options: CompilerOptions): void {
    runtimeCompilerOptions = {
        ...runtimeCompilerOptions,
        ...options,
    };
}
export function clearRuntimeCompilerOptions(): void {
    runtimeCompilerOptions = {};
}
export function loadCompilerOptions(): CompilerOptions {
    const environmentReferenceName = process.env.DATAVERSE_CONNECTION_REFERENCE_NAME?.trim();
    return {
        ...runtimeCompilerOptions,
        dataverseConnectionReferenceName: runtimeCompilerOptions.dataverseConnectionReferenceName ??
            environmentReferenceName ??
            undefined,
    };
}