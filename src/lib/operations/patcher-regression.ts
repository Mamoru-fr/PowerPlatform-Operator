import { assertPatchApplied, planUpdateActionInput } from "../flows/patcher.js";

/**
 * Regression for the semantic patcher (plan/apply/rollback write path).
 * Pure local: no network. The live write itself is proven by compile:probe
 * (updateClientData + read-back + hash-verified rollback on the test flow).
 */

const clientdata = JSON.stringify({
    properties: {
        definition: {
            actions: {
                Compose_ok: { type: "Compose", inputs: "avant" },
                Foreach_loop: { type: "Foreach", inputs: "@createArray(1)" },
            },
        },
    },
});

function expectThrow(fn: () => unknown, messagePart: string, label: string): void {
    try {
        fn();
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes(messagePart)) {
            throw new Error(`${label}: expected error containing '${messagePart}', got '${message}'.`, { cause: error });
        }
        return;
    }
    throw new Error(`${label}: expected an error containing '${messagePart}', but none was thrown.`);
}

// --- positive: plan a Compose input update --------------------------------
const planned = planUpdateActionInput(clientdata, "Compose_ok", '"après"');
if (planned.patch.kind !== "updateActionInput") {
    throw new Error(`patch.kind must be 'updateActionInput', got '${planned.patch.kind}'.`);
}
if (planned.patch.actionName !== "Compose_ok") {
    throw new Error(`patch.actionName must be 'Compose_ok', got '${planned.patch.actionName}'.`);
}
if (planned.patch.before !== "avant") {
    throw new Error(`patch.before must be 'avant', got ${JSON.stringify(planned.patch.before)}.`);
}
if (planned.patch.after !== '"après"') {
    throw new Error(`patch.after must be the new value, got ${JSON.stringify(planned.patch.after)}.`);
}

// the patched clientdata carries the new value, the original is untouched
// (in serialized JSON the inner quotes are escaped, so match on the bare word)
if (!planned.clientdata.includes("après")) {
    throw new Error("Patched clientdata must contain the new value.");
}
if (clientdata.includes("après")) {
    throw new Error("Original clientdata must stay immutable after planning.");
}

// --- positive: assertPatchApplied passes on the patched clientdata --------
assertPatchApplied(planned.clientdata, planned.patch);

// --- negative: unknown action is rejected ---------------------------------
expectThrow(
    () => planUpdateActionInput(clientdata, "Compose_inconnu", '"x"'),
    "not found",
    "unknown action",
);

// --- negative: non-Compose action is rejected (V1) -------------------------
expectThrow(
    () => planUpdateActionInput(clientdata, "Foreach_loop", '"x"'),
    "V1 only supports Compose inputs",
    "non-Compose action",
);

// --- negative: assertPatchApplied detects a divergent clientdata ----------
expectThrow(
    () => assertPatchApplied(clientdata, planned.patch),
    "Semantic patch verification failed",
    "divergent clientdata",
);

console.log("PASS: semantic patcher plan/verify contract (positive + 3 negatives)");
