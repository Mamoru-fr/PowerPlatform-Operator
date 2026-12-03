import { readJsonFile } from "../core/json.js";
import { getRequiredEnvironmentValue, requireEnvironmentConfirmation } from "../core/environment.js";
import { parseFlowId } from "../core/identifiers.js";
import type { OperatorIR } from "../ir/model.js";
import { pullFlow, pushFlow, undoPush, verifyFlow } from "./code-first.js";

/**
 * A9 — the full code-first loop, proven live on the disposable test flow:
 *   pull → edit the IR → push → verify (edited = equivalent, original = diff)
 *   → undo → bit-exact restore (hash identical to the first pull).
 * Write operations run with an explicit CONFIRM_WRITE on the TEST flow only;
 * any failure rolls back automatically (push design).
 */

function expect(condition: unknown, message: string): void {
    if (!condition) {
        throw new Error(`FAIL: ${message}`);
    }
}

async function main(): Promise<void> {
    requireEnvironmentConfirmation("CONFIRM_WRITE");
    const flowId = parseFlowId(getRequiredEnvironmentValue("TEST_FLOW_ID"));

    // 1. PULL — live → local IR
    const pulled = await pullFlow(flowId);
    expect(pulled.nodes > 0, "pulled IR must contain nodes");
    console.log(`[1] PULL  ok — ${pulled.flowName}, ${pulled.nodes} nodes, hash ${pulled.hash.slice(0, 12)}…`);

    // 2. EDIT — replace one Compose value with a valid literal in the local IR
    // (lesson live 2026-11-29: appending text to an @-expression produces an
    // invalid template — Power Automate rejected it AND the automatic rollback
    // restored the flow. Hardening note: the local validator does not yet
    // parse @-expression syntax — tracked as compiler debt.)
    const ir = await readJsonFile<OperatorIR>(pulled.irPath);
    const compose = ir.nodes.find((n) => n.brick === "core.compose" && typeof n.config.value === "string");
    if (!compose || typeof compose.config.value !== "string") {
        throw new Error("FAIL: the test flow must contain a string Compose to edit");
    }
    const _originalValue = compose.config.value as string;
    // unique value → the regression is idempotent even if a previous run left
    // its push applied (the undo below restores the pre-push state anyway)
    compose.config.value = `A9 regression value ${new Date().toISOString()}`;
    const editedPath = pulled.irPath.replace("ir.json", "ir-edited.json");
    await (await import("node:fs/promises")).writeFile(editedPath, JSON.stringify(ir, null, 2), "utf8");
    console.log(`[2] EDIT  ok — Compose '${compose.id}' value edited`);

    // 3. PUSH — validate + compile + round-trip + write + read-back
    const pushed = await pushFlow(flowId, editedPath);
    expect(pushed.status === "PUSHED", `push must succeed, got '${pushed.status}': ${pushed.failure}`);
    expect(pushed.liveComparison.equivalent, `live must equal edited IR after push: ${pushed.liveComparison.differences.join("; ")}`);
    console.log(`[3] PUSH  ok — write applied, live read-back equivalent`);

    // 4. VERIFY — edited IR matches live, original IR differs
    const verifyEdited = await verifyFlow(flowId, editedPath);
    expect(verifyEdited.equivalent, "verify(edited) must be equivalent right after push");
    const verifyOriginal = await verifyFlow(flowId, pulled.irPath);
    expect(!verifyOriginal.equivalent, "verify(original) must DIFFER while the edit is applied");
    console.log(`[4] VERIFY ok — edited=equivalent, original=different (as expected)`);

    // 5. UNDO — hash-protected restore of the pre-push original
    const undone = await undoPush(flowId);
    expect(undone.status === "ROLLED_BACK" && undone.writeApplied, `undo must restore, got '${undone.status}': ${undone.failure}`);

    // 6. PROOF — the live flow is bit-exact identical to the first pull
    const repulled = await pullFlow(flowId);
    expect(repulled.hash === pulled.hash, `live hash must be restored bit-exact: ${pulled.hash.slice(0, 12)}… vs ${repulled.hash.slice(0, 12)}…`);
    const verifyRestored = await verifyFlow(flowId, pulled.irPath);
    expect(verifyRestored.equivalent, "verify(original) must be equivalent after undo");
    console.log(`[6] PROOF ok — live hash identical to the first pull (bit-exact restore)`);

    console.log("PASS: code-first loop — pull/edit/push/verify/undo, write proven, bit-exact restore");
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
