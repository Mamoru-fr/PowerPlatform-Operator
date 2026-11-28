import { compileIR } from "./build.js";
import { validateCompilableIR } from "./validate.js";
import type { OperatorIR } from "../ir/model.js";

function fixture(): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "switch-regression", name: "Switch regression" },
        nodes: [
            { id: "trigger", brick: "core.manualTrigger", label: "Manual", support: "native", risk: "LOW", config: {} },
            { id: "route", brick: "control.switch", label: "Route", support: "native", risk: "LOW", config: { expression: "@triggerBody()?['status']" } },
            { id: "ready", brick: "core.compose", label: "Ready", support: "native", risk: "LOW", config: { value: "ready" } },
            { id: "cancelled", brick: "core.compose", label: "Cancelled", support: "native", risk: "LOW", config: { value: "cancelled" } },
            { id: "fallback", brick: "core.compose", label: "Fallback", support: "native", risk: "LOW", config: { value: "fallback" } },
        ],
        edges: [
            { from: "trigger", to: "route", kind: "control" },
            { from: "route", to: "ready", kind: "contains", branch: "case:Ready" },
            { from: "route", to: "cancelled", kind: "contains", branch: "case:Cancelled" },
            { from: "route", to: "fallback", kind: "contains", branch: "default" },
        ],
        warnings: [],
        risk: "LOW",
    };
}

const ir = fixture();
const validation = validateCompilableIR(ir);
if (!validation.valid) {
    throw new Error(JSON.stringify(validation.issues));
}

const result = compileIR(ir);
const action = result.definition.actions.route as Record<string, unknown>;
const cases = action.cases as Record<string, Record<string, unknown>>;
const defaultBranch = action.default as Record<string, unknown>;

if (action.type !== "Switch" || !cases.Ready || !cases.Cancelled || !defaultBranch.actions) {
    throw new Error("Switch compiler output is incomplete.");
}

const invalid = fixture();
invalid.nodes.find((node) => node.id === "route")!.config = {};
invalid.edges.find((edge) => edge.to === "ready")!.branch = "banana";
const invalidCodes = validateCompilableIR(invalid).issues.map((issue) => issue.code);

for (const expected of ["SWITCH_EXPRESSION_MISSING", "SWITCH_BRANCH_INVALID"]) {
    if (!invalidCodes.includes(expected)) {
        throw new Error(`Missing expected validation code ${expected}.`);
    }
}

console.log("PASS: Switch cases/default compilation and validation");