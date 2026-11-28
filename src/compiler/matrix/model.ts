export type MatrixGate = "validate" | "build" | "shape" | "roundtrip" | "negative" | "dependencies";
export interface MatrixNegativeCase {
    fixture: string;
    expectedCodes: string[];
}
export interface MatrixCase {
    id: string;
    family: string;
    fixture: string;
    expectedBricks: string[];
    expectedOpenApi?: {
        operationId: string;
        parameterKeys: string[];
        placement: "action" | "trigger";
    };
    negatives?: MatrixNegativeCase[];
    microsoft: "ELIGIBLE" | "LOCAL_ONLY" | "DESTRUCTIVE";
}
export interface MatrixGateResult {
    gate: MatrixGate;
    status: "PASS" | "FAIL" | "NOT_APPLICABLE" | "MISSING";
    details?: string;
}
export interface MatrixCaseResult {
    id: string;
    family: string;
    microsoft: MatrixCase["microsoft"];
    gates: MatrixGateResult[];
    success: boolean;
}