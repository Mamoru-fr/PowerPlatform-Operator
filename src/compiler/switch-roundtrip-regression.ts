import { readFileSync } from "node:fs";
import type { OperatorIR } from "../ir/model.js";
import { roundtripIR } from "./roundtrip.js";
import { validateCompilableIR } from "./validate.js";

const ir = JSON.parse(
    readFileSync("./examples/compiler-switch.json", "utf8"),
) as OperatorIR;
const validation = validateCompilableIR(ir);

if (!validation.valid) {
    throw new Error(JSON.stringify(validation.issues));
}

const report = roundtripIR(ir);
if (!report.equivalent) {
    throw new Error(JSON.stringify(report.differences));
}

const branches = report.reimported.edges
    .filter((edge) => edge.kind === "contains" && edge.from === "actions/route_status")
    .map((edge) => edge.branch)
    .sort();

if (JSON.stringify(branches) !== JSON.stringify(["case:Cancelled", "case:Ready", "default"])) {
    throw new Error(`Switch containment branches were not reconstructed: ${JSON.stringify(branches)}.`);
}

console.log("PASS: Switch semantic round-trip with nested Condition and Foreach");