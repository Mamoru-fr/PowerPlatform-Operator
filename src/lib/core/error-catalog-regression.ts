import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ERROR_CATALOG, explainIssue, explainIssues } from "./errors.js";
import { validateCompilableIR } from "../compiler/validate.js";
import type { OperatorIR } from "../ir/model.js";

function expect(value: boolean, message: string): void {
    if (!value) {
        throw new Error(message);
    }
}

// ---------------------------------------------------------------- 1. contrat
// Liste de référence : tout code émis quelque part dans src/ doit avoir une
// entrée de catalogue avec message lisible + suggestion (décision D6).
const REFERENCE_CODES = [
    "CONDITION_BRANCH_INVALID",
    "CONDITION_BRANCH_MISSING",
    "CONDITION_COUNT",
    "CONDITION_EXPRESSION_MISSING",
    "CRITICAL_BRICK_DISABLED",
    "DANGLING_CONTAINMENT_EDGE",
    "DANGLING_EDGE",
    "FOREACH_BRANCH_INVALID",
    "FOREACH_BRANCH_MISSING",
    "FOREACH_EXPRESSION_MISSING",
    "ITERATION_CONTEXT_MISSING",
    "LOOP_TARGET_NOT_FOUND",
    "MULTIPLE_CONTAINER_PARENTS",
    "NORMALIZED_ACTION_NAME_COLLISION",
    "OPENAPI_PARAMETERS_MISSING",
    "OPENAPI_REQUIRED_PARAMETER_MISSING",
    "SCOPE_BRANCH_INVALID",
    "SCOPE_BRANCH_MISSING",
    "SWITCH_BRANCH_INVALID",
    "SWITCH_BRANCH_MISSING",
    "SWITCH_CASE_DUPLICATE",
    "SWITCH_EXPRESSION_MISSING",
    "TRIGGER_COUNT",
    "UNSUPPORTED_BRICK",
    "UNTIL_BRANCH_INVALID",
    "UNTIL_BRANCH_MISSING",
    "UNTIL_COUNT_INVALID",
    "UNTIL_EXPRESSION_MISSING",
    "UNTIL_LIMIT_INVALID",
    "UNTIL_TIMEOUT_INVALID",
    "CONTAINMENT_PARENT_INVALID",
    "CONTAINMENT_CHILD_INVALID",
    "CONTAINMENT_CYCLE",
    "AUTH_TOKEN_MALFORMED",
    "RESPONSE_STATUS_CODE_MISSING",
    "RESPONSE_STATUS_CODE_INVALID",
    "CHILDFLOW_WORKFLOW_ID_MISSING",
    "CHILDFLOW_WORKFLOW_ID_INVALID",
    "RECURRENCE_SCHEDULE_MISSING",
    "RECURRENCE_FREQUENCY_INVALID",
    "RECURRENCE_INTERVAL_INVALID",
    "LEGACY_EXPRESSION_NOT_COMPILABLE",
    "FLOW_CREATE_NOT_VERIFIED",
    "FLOW_NAME_MISSING",
    "BUSINESS_EVENT_TABLE_MISSING",
    "BUSINESS_EVENT_SDK_MESSAGE_MISSING",
    "CONNECTION_REFERENCE_MISSING",
    "AIBUILDER_PROMPT_ID_MISSING",
    "AIBUILDER_PARAMETERS_MISSING",
];

for (const code of REFERENCE_CODES) {
    const entry = ERROR_CATALOG[code];
    if (!entry) {
        throw new Error(`Code '${code}' has no catalog entry (decision D6).`);
    }
    if (typeof entry.message !== "string" || entry.message.trim().length === 0) {
        throw new Error(`Code '${code}' has an empty message.`);
    }
    if (typeof entry.suggestion !== "string" || entry.suggestion.trim().length === 0) {
        throw new Error(`Code '${code}' has an empty suggestion.`);
    }
}

// ---------------------------------------------------------------- 2. scan dynamique
// Tout code émis avec un littéral `code: "..."` doit être catalogué :
// une nouvelle brique qui introduit un code sans catalogue passe rouge.
function collectTsFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
            collectTsFiles(path, out);
        } else if (entry.name.endsWith(".ts")) {
            out.push(path);
        }
    }
    return out;
}

const scannedRoots = ["src/lib/compiler", "src/lib/core", "src/lib/auth", "src/lib/ir"];
const literalCodes = new Set<string>();
for (const root of scannedRoots) {
    if (!statSync(root).isDirectory()) continue;
    for (const file of collectTsFiles(root)) {
        const content = readFileSync(file, "utf8");
        for (const match of content.matchAll(/code:\s*"([A-Z_]+)"/g)) {
            literalCodes.add(match[1]);
        }
    }
}
for (const code of literalCodes) {
    expect(code in ERROR_CATALOG, `Emitted code '${code}' is missing from the error catalog.`);
}

// ---------------------------------------------------------------- 3. explain
const explained = explainIssue("CONDITION_BRANCH_INVALID");
expect(explained.code === "CONDITION_BRANCH_INVALID", "explainIssue must echo the code");
expect(explained.suggestion.length > 0, "explainIssue must provide a suggestion");
const unknown = explainIssue("TOTALLY_UNKNOWN_CODE");
expect(unknown.message.length > 0, "explainIssue must degrade gracefully on unknown codes");

// ---------------------------------------------------------------- 4. câblage
// Un IR invalide réel passe par validateCompilableIR puis explainIssues :
// chaque issue ressort enrichie d'un message lisible + suggestion.
const invalidIR = {
    version: 1,
    kind: "workflow",
    metadata: { sourceId: "error-catalog", name: "error-catalog" },
    nodes: [
        { id: "trigger", brick: "core.manualTrigger", label: "Manual", support: "native", risk: "LOW", config: {} },
        { id: "check", brick: "control.condition", label: "Check", support: "native", risk: "MEDIUM", config: {} },
        { id: "child", brick: "core.compose", label: "Child", support: "native", risk: "LOW", config: { value: "x" } },
    ],
    edges: [
        { from: "check", to: "child", kind: "contains", branch: "banana" },
    ],
    warnings: [],
    risk: "LOW",
} as unknown as OperatorIR;

const validation = validateCompilableIR(invalidIR);
expect(!validation.valid, "The fixture must be invalid");
const enriched = explainIssues(validation.issues);
const invalidBranch = enriched.find((issue) => issue.code === "CONDITION_BRANCH_INVALID");
if (!invalidBranch) {
    throw new Error("CONDITION_BRANCH_INVALID must be reported");
}
expect(invalidBranch.humanMessage.length > 0, "Enriched issues must carry a human message");
expect(invalidBranch.suggestion.length > 0, "Enriched issues must carry a suggestion");;

console.log(`PASS: error catalog complete — ${Object.keys(ERROR_CATALOG).length} documented codes, ${literalCodes.size} dynamically scanned, validation output enriched`);
