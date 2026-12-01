import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ERROR_CATALOG } from "../core/errors.js";
import { compileIR } from "./build.js";
import { roundtripIR } from "./roundtrip.js";
import { validateCompilableIR } from "./validate.js";
import type { OperatorIR } from "../ir/model.js";

/**
 * Fixtures sweep — the broad anti-regression net over the whole example
 * corpus (decision: strengthen the gate at every new brick).
 *
 * Contract:
 *  - every file in examples/ MUST be declared in one of the three lists
 *    below (an undeclared new fixture fails the sweep);
 *  - VALID fixtures must validate, build AND round-trip;
 *  - VALIDATE_ONLY fixtures must validate and build, but round-trip is
 *    documented as not applicable (known gap, see comment);
 *  - INVALID fixtures must be rejected, and every emitted error code must
 *    exist in the error catalog (decision D6).
 */
const EXAMPLES_DIR = "examples";

// Full compile/round-trip contract.
const EXPECTED_VALID = new Set([
    "compiler-hello.json",
    "compiler-condition.json",
    "compiler-condition-main.json",
    "compiler-scope-main.json",
    "compiler-foreach-main.json",
    "compiler-foreach-item.json",
    "compiler-modern-foreach.json",
    "compiler-nested-foreach-condition.json",
    "compiler-switch.json",
    "compiler-until.json",
    "compiler-dataverse.json",
    "compiler-dataverse-trigger.json",
    "compiler-dataverse-businessevent.json",
    "compiler-aibuilder-prompt.json",
    "compiler-data-ops.json",
    "compiler-outlook-Manager_V2.json",
    "compiler-outlook-SearchUserV2.json",
    "compiler-sharepoint-CreateFile.json",
    "compiler-sharepoint-CreateNewFolder.json",
    "compiler-sharepoint-CreateSharingLink.json",
    "compiler-sharepoint-GetFileContent.json",
    "compiler-sharepoint-GetFileItems.json",
    "compiler-sharepoint-GetOnNewFileItems.json",
    "compiler-sharepoint-PatchFileItem.json",
    "compiler-teams-PostCardToConversation.json",
    "compiler-core-response.json",
    "compiler-childflow.json",
    "compiler-recurrence.json",
]);

// Validates and builds, but round-trip is knowingly divergent.
// (Category currently EMPTY: the containment-integrity hardening moved its
// only member to EXPECTED_INVALID — the validator now rejects containment
// edges from non-containers. Kept for future known gaps.)
const EXPECTED_VALIDATE_ONLY = new Set<string>([]);

// Must be rejected — every emitted code must be cataloged (D6).
const EXPECTED_INVALID = new Set([
    "compiler-condition-missing-branch.json",
    "compiler-condition-invalid-branch.json",
    "compiler-condition-multiple-parents.json",
    "compiler-scope-invalid-branch.json",
    "compiler-foreach-invalid.json",
    "compiler-item-outside.json",
    "compiler-items-unknown.json",
    "compiler-name-collision.json",
    "compiler-switch-invalid.json",
    "compiler-until-invalid.json",
    "compiler-containment-parent-invalid.json",
    "compiler-containment-child-trigger.json",
    "compiler-containment-cycle.json",
    "compiler-dataverse-invalid.json",
    "compiler-dataverse-trigger-invalid.json",
    "compiler-dataverse-delete-rejected.json",
    "compiler-data-ops-invalid.json",
    "compiler-outlook-Manager_V2-invalid.json",
    "compiler-outlook-SearchUserV2-invalid.json",
    "compiler-sharepoint-CreateFile-invalid.json",
    "compiler-sharepoint-CreateNewFolder-invalid.json",
    "compiler-sharepoint-CreateSharingLink-invalid.json",
    "compiler-sharepoint-GetFileContent-invalid.json",
    "compiler-sharepoint-GetFileItems-invalid.json",
    "compiler-sharepoint-GetOnNewFileItems-invalid.json",
    "compiler-sharepoint-PatchFileItem-invalid.json",
    "compiler-teams-PostCardToConversation-invalid.json",
    "compiler-core-response-invalid.json",
    "compiler-childflow-invalid.json",
    "compiler-recurrence-invalid.json",
    "compiler-dataverse-businessevent-invalid.json",
    "compiler-aibuilder-prompt-invalid.json",
]);

function loadFixture(name: string): OperatorIR {
    return JSON.parse(readFileSync(join(EXAMPLES_DIR, name), "utf8")) as OperatorIR;
}

const declared = new Set([...EXPECTED_VALID, ...EXPECTED_VALIDATE_ONLY, ...EXPECTED_INVALID]);
const onDisk = new Set(readdirSync(EXAMPLES_DIR).filter((file) => file.endsWith(".json")));

const undeclared = [...onDisk].filter((file) => !declared.has(file));
if (undeclared.length > 0) {
    throw new Error(`Undeclared fixture(s) in examples/: ${undeclared.join(", ")}. Add them to the sweep contract.`);
}
const missing = [...declared].filter((file) => !onDisk.has(file));
if (missing.length > 0) {
    throw new Error(`Declared fixture(s) missing from examples/: ${missing.join(", ")}.`);
}

let roundtripped = 0;
let built = 0;
let rejected = 0;
const emittedCodes = new Set<string>();

for (const name of EXPECTED_VALID) {
    const ir = loadFixture(name);
    const validation = validateCompilableIR(ir);
    if (!validation.valid) {
        throw new Error(`Fixture '${name}' must be valid. Issues: ${JSON.stringify(validation.issues.map((issue) => issue.code))}`);
    }
    compileIR(ir);
    built += 1;
    const report = roundtripIR(ir);
    if (!report.equivalent) {
        throw new Error(`Fixture '${name}' must round-trip. Differences: ${JSON.stringify(report.differences)}`);
    }
    roundtripped += 1;
}

for (const name of EXPECTED_VALIDATE_ONLY) {
    const ir = loadFixture(name);
    const validation = validateCompilableIR(ir);
    if (!validation.valid) {
        throw new Error(`Fixture '${name}' must validate (known-gap category).`);
    }
    compileIR(ir);
    built += 1;
}

for (const name of EXPECTED_INVALID) {
    const ir = loadFixture(name);
    const validation = validateCompilableIR(ir);
    if (validation.valid) {
        throw new Error(`Fixture '${name}' must be rejected.`);
    }
    for (const issue of validation.issues) {
        emittedCodes.add(issue.code);
        if (!(issue.code in ERROR_CATALOG)) {
            throw new Error(`Fixture '${name}' emits uncataloged code '${issue.code}' (decision D6).`);
        }
    }
    rejected += 1;
}

if (rejected !== EXPECTED_INVALID.size) {
    throw new Error("Invalid fixture count mismatch.");
}

console.log(
    `PASS: fixtures sweep — ${onDisk.size} fixtures: ` +
    `${EXPECTED_VALID.size} valid (build + round-trip), ` +
    `${EXPECTED_VALIDATE_ONLY.size} validate-only (known gap documented), ` +
    `${rejected} rejected with cataloged codes (${emittedCodes.size} distinct)`
);
