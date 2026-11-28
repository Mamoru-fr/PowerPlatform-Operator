import { readFileSync } from "node:fs";
import type { OperatorIR } from "../ir/model.js";
import { compileIR } from "./build.js";
import { roundtripIR } from "./roundtrip.js";
import { validateCompilableIR } from "./validate.js";

function loadFixture(): OperatorIR {
    return JSON.parse(readFileSync("./examples/compiler-until.json", "utf8")) as OperatorIR;
}

const ir = loadFixture();
const validation = validateCompilableIR(ir);
if (!validation.valid) {
    throw new Error(JSON.stringify(validation.issues));
}
const artifact = compileIR(ir);
const action = artifact.definition.actions.wait_until_ready;
if (
    action.type !== "Until" ||
    action.expression !== "@equals(1, 1)" ||
    JSON.stringify(action.limit) !== JSON.stringify({ count: 60, timeout: "PT1H" }) ||
    !action.actions?.inside_compose ||
    action.actions.inside_condition?.type !== "If"
) {
    throw new Error("Until compiler output is incomplete or differs from the Microsoft donor contract.");
}
const roundtrip = roundtripIR(ir);
if (!roundtrip.equivalent) {
    throw new Error(JSON.stringify(roundtrip.differences));
}
const branches = roundtrip.reimported.edges
    .filter((edge) => edge.kind === "contains" && edge.from === "actions/wait_until_ready")
    .map((edge) => edge.branch);
if (branches.length !== 2 || branches.some((branch) => branch !== "body")) {
    throw new Error(`Until body containment was not reconstructed: ${JSON.stringify(branches)}.`);
}
const invalid = loadFixture();
const until = invalid.nodes.find((node) => node.id === "wait-until-ready")!;
until.config = { expression: "", limit: { count: 0, timeout: "" } };
invalid.edges.find((edge) => edge.to === "inside-compose")!.branch = "banana";
const codes = validateCompilableIR(invalid).issues.map((issue) => issue.code);
for (const expected of [
    "UNTIL_EXPRESSION_MISSING",
    "UNTIL_COUNT_INVALID",
    "UNTIL_TIMEOUT_INVALID",
    "UNTIL_BRANCH_INVALID",
]) {
    if (!codes.includes(expected)) {
        throw new Error(`Missing expected validation code ${expected}.`);
    }
}
console.log("PASS: Until donor contract, nested containers, validation and semantic round-trip");