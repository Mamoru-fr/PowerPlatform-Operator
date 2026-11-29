import { importFlowToIR } from "../ir/importer.js";
import { validateCompilableIR } from "../compiler/validate.js";
import type { PowerAutomateClientData } from "../power-automate/model.js";

/**
 * A6 — decision D8 (Alexis, 2026-11-29): the legacy `Expression` action type
 * (1 dead usage in a historical flow) is NOT compiled into a brick. Instead
 * the importer must surface it as a CLEARLY RECOGNIZED legacy node — never a
 * blind opaque — and the compiler must reject it with a readable, cataloged
 * message. Pure local, no network.
 */

function expect(condition: unknown, message: string): void {
    if (!condition) {
        throw new Error(`FAIL: ${message}`);
    }
}

const clientdata = JSON.stringify({
    properties: {
        definition: {
            triggers: { manual: { type: "Request", kind: "Button", inputs: { schema: { type: "object", properties: {} } } } },
            actions: {
                Legacy_expression: { type: "Expression", inputs: "@equals(1, 1)" },
            },
        },
        connectionReferences: {},
    },
}) as string;

// --- the importer recognizes Expression as a legacy node, never opaque ----
const ir = importFlowToIR("test-id", "test-flow", clientdata);
const node = ir.nodes.find((n) => n.brick === "core.expressionLegacy");
expect(node, "import must produce a core.expressionLegacy node (decision D8)");
expect(node?.support === "recognized", `legacy node support must be 'recognized', got '${node?.support}'`);
expect(!ir.nodes.some((n) => n.support === "opaque"), "no node may be opaque anymore (D8)");
expect(node?.config.legacy === true, "legacy node must carry config.legacy = true");
expect(node?.config.inputs === "@equals(1, 1)", `legacy node must keep its inputs, got ${JSON.stringify(node?.config.inputs)}`);

// --- the compiler rejects it with a readable, cataloged message -----------
const validation = validateCompilableIR(ir);
expect(!validation.valid, "an IR containing a legacy Expression must not compile");
const codes = validation.issues.map((issue) => issue.code);
expect(codes.includes("LEGACY_EXPRESSION_NOT_COMPILABLE"), `expected LEGACY_EXPRESSION_NOT_COMPILABLE, got ${codes.join(", ")}`);
const issue = validation.issues.find((i) => i.code === "LEGACY_EXPRESSION_NOT_COMPILABLE");
expect((issue?.message ?? "").includes("Expression"), "the error message must mention the legacy Expression type");

console.log("PASS: legacy Expression (decision D8) — recognized legacy node, readable rejection");
