import { mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { sha256 } from "../core/hash.js";
import { getRequiredEnvironmentValue } from "../core/environment.js";
import { parseFlowId } from "../core/identifiers.js";
import type { FlowId } from "../core/identifiers.js";
import { readJsonFile } from "../core/json.js";
import { config } from "../core/config.js";
import { getFlow, updateClientData } from "./repository.js";
import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";
import { compileIR } from "../compiler/build.js";
import { roundtripIR, compareSemanticIR } from "../compiler/roundtrip.js";
import { validateCompilableIR } from "../compiler/validate.js";
import { explainIssues, OperatorError } from "../core/errors.js";
import { writeRecoveryArtifact } from "../security/artifact-policy.js";

/**
 * A9 — the code-first loop: `flow pull`, `flow push`, `flow verify` (v2.4.11).
 *
 * pull   : live flow → exact IR (RECOVERY artifacts, versionable) + original.
 * push   : local IR → validate (readable issues) → compile → local round-trip
 *          → CONFIRM_WRITE → live write → read-back semantic comparison →
 *          automatic rollback if verification fails. The pre-push original is
 *          always stored for `push:undo` (hash-protected restore).
 * verify : compare the live flow against the local IR — the flow's git status.
 */

export interface PullResult {
    flowId: string;
    flowName: string;
    directory: string;
    irPath: string;
    originalPath: string;
    metaPath: string;
    etag: string | null;
    hash: string;
    nodes: number;
}

export interface PushResult {
    flowId: string;
    flowName: string;
    writeApplied: boolean;
    liveComparison: { equivalent: boolean; differences: string[] };
    status: "PUSHED" | "FAILED_AND_ROLLED_BACK" | "ROLLED_BACK";
    failure: string | null;
    directory: string;
}

export interface VerifyResult {
    flowId: string;
    flowName: string;
    equivalent: boolean;
    differences: string[];
    liveEtag: string | null;
    liveHash: string;
    localHashSource: "local-ir";
}

function flowDirectory(flowId: string): string {
    return resolve(config.outputDir, "flows", flowId);
}

async function loadLocalIR(irPath: string): Promise<OperatorIR> {
    const raw = await readJsonFile<unknown>(irPath);
    // artifacts are wrapped (security envelope) — plain IR JSON also accepted
    const candidate = raw as { payload?: unknown };
    const ir = (candidate && typeof candidate === "object" && "payload" in candidate ? candidate.payload : raw) as OperatorIR;
    if (!ir || !Array.isArray((ir as OperatorIR).nodes)) {
        throw new Error(`'${irPath}' is not an Operator IR document.`);
    }
    return ir;
}

export async function pullFlow(rawFlowId: string): Promise<PullResult> {
    const flowId = parseFlowId(rawFlowId);
    const flow = await getFlow(flowId);
    const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
    const hash = sha256(flow.body.clientdata);
    const directory = flowDirectory(flowId);
    await mkdir(directory, { recursive: true });
    const irPath = resolve(directory, "ir.json");
    const originalPath = resolve(directory, "clientdata-original.json");
    const metaPath = resolve(directory, "meta.json");
    await writeRecoveryArtifact(irPath, ir);
    await writeRecoveryArtifact(originalPath, JSON.parse(flow.body.clientdata));
    await writeRecoveryArtifact(metaPath, {
        flowId,
        flowName: flow.body.name,
        etag: flow.etag,
        modifiedOn: flow.body.modifiedon,
        hash,
        pulledAt: new Date().toISOString(),
    });
    return {
        flowId,
        flowName: flow.body.name,
        directory,
        irPath,
        originalPath,
        metaPath,
        etag: flow.etag,
        hash,
        nodes: ir.nodes.length,
    };
}

/**
 * C1 — préservation des connexions au push. Le compilateur émet des refs
 * « Invoker » pour tout connecteur utilisé ; si l'IR authoring ne déclare
 * pas de connexions et que le flow live en possède, on garde les refs du
 * live (sinon le push débrancherait le flow — la leçon C1 inversée).
 * Retourne le clientDataObject ET la chaîne clientdata à pousser.
 */
export function preserveLiveConnectionReferences(
    compiled: ReturnType<typeof compileIR>,
    liveClientdata: string,
    irConnections: Record<string, string> | undefined,
): { clientDataObject: ReturnType<typeof compileIR>["clientDataObject"]; clientdata: string } {
    if (irConnections && Object.keys(irConnections).length > 0) {
        return { clientDataObject: compiled.clientDataObject, clientdata: compiled.clientdata };
    }
    let liveRefs: Record<string, unknown> | undefined;
    try {
        const parsed = JSON.parse(liveClientdata) as { properties?: { connectionReferences?: Record<string, unknown> } };
        liveRefs = parsed.properties?.connectionReferences;
    } catch {
        liveRefs = undefined;
    }
    if (!liveRefs || Object.keys(liveRefs).length === 0) {
        return { clientDataObject: compiled.clientDataObject, clientdata: compiled.clientdata };
    }
    const clientDataObject = structuredClone(compiled.clientDataObject) as typeof compiled.clientDataObject;
    clientDataObject.properties.connectionReferences = JSON.parse(JSON.stringify(liveRefs)) as typeof clientDataObject.properties.connectionReferences;
    return { clientDataObject, clientdata: JSON.stringify(clientDataObject) };
}

export async function pushFlow(rawFlowId: string, irPath: string, options?: { confirmWrite?: string }): Promise<PushResult> {
    const confirm = options?.confirmWrite ?? process.env.CONFIRM_WRITE;
    if (confirm !== "YES") {
        throw new Error("Set CONFIRM_WRITE=YES to push.");
    }
    const flowId = parseFlowId(rawFlowId);
    const ir = await loadLocalIR(irPath);
    return applyPushedIR(flowId, ir);
}

/**
 * Cœur du push appelé par le contrôleur flow.apply : la confirmation
 * d'écriture appartient au policy (application/policy.ts), pas au
 * service (leçon flow.create, PR #106). L'IR est un objet — l'IA MCP
 * n'a pas de disque.
 */
export async function applyFlowIR(rawFlowId: string, ir: OperatorIR): Promise<PushResult> {
    return applyPushedIR(parseFlowId(rawFlowId), ir);
}

async function applyPushedIR(flowId: FlowId, ir: OperatorIR): Promise<PushResult> {
    // Gate 1 — validate (readable issues, decision D6)
    const validation = validateCompilableIR(ir);
    if (!validation.valid) {
        const explained = explainIssues(validation.issues.map((issue) => ({ code: issue.code, message: issue.message })));
        const lines = explained.map((issue) => `- [${issue.code}] ${issue.message}\n  → ${issue.suggestion}`);
        throw new OperatorError("COMPILE_NOT_COMPILABLE", `Local IR is not compilable:\n${lines.join("\n")}`, {
            issues: validation.issues,
        });
    }

    // Gate 2 — local round-trip must be lossless before touching the live flow
    const localRoundtrip = roundtripIR(ir);
    if (!localRoundtrip.equivalent) {
        throw new OperatorError("LOCAL_ROUNDTRIP_FAILED", localRoundtrip.differences.join("; "));
    }

    const compiled = compileIR(ir);
    const original = await getFlow(flowId);

    // Garde C1 — ne jamais débrancher un flow existant : si l'IR authoring
    // ne déclare pas de connexions, on réutilise celles du flow live.
    const preserved = preserveLiveConnectionReferences(compiled, original.body.clientdata, ir.connections);
    compiled.clientDataObject = preserved.clientDataObject;
    compiled.clientdata = preserved.clientdata;

    if (original.body.name !== ir.metadata.name) {
        throw new OperatorError("FLOW_IDENTITY_MISMATCH", `Flow identity mismatch: local IR targets '${ir.metadata.name}', live flow is '${original.body.name}'.`);
    }
    if (!original.etag) {
        throw new OperatorError("MISSING_ETAG", "Target flow has no ETag.");
    }
    const originalHash = sha256(original.body.clientdata);
    const directory = resolve(flowDirectory(flowId), `push-${Date.now()}`);
    await mkdir(directory, { recursive: true });
    await writeRecoveryArtifact(resolve(directory, "original-clientdata.json"), JSON.parse(original.body.clientdata));
    await writeRecoveryArtifact(resolve(directory, "pushed-clientdata.json"), compiled.clientDataObject);
    await writeRecoveryArtifact(resolve(directory, "undo.json"), {
        flowId,
        originalHash,
        originalClientdataPath: resolve(directory, "original-clientdata.json"),
        pushedAt: new Date().toISOString(),
    });

    let writeApplied = false;
    let failure: unknown = null;
    let liveComparison: PushResult["liveComparison"] = { equivalent: false, differences: ["not compared (write not applied)"] };
    try {
        await updateClientData(flowId, compiled.clientdata, original.etag);
        writeApplied = true;
        const readBack = await getFlow(flowId);
        const liveIR = importFlowToIR(readBack.body.workflowid, readBack.body.name, readBack.body.clientdata);
        const comparison = compareSemanticIR(ir, liveIR);
        liveComparison = { equivalent: comparison.equivalent, differences: comparison.differences };
        if (!comparison.equivalent) {
            throw new Error(`Live read-back differs from local IR: ${comparison.differences.join("; ")}`);
        }
    }
    catch (error) {
        failure = error;
        if (writeApplied) {
            // mandatory rollback — never leave a failed push behind.
            // In the catch (not finally): a throw here must not mask the
            // original failure (oxlint no-unsafe-finally).
            try {
                const current = await getFlow(flowId);
                if (current.etag && sha256(current.body.clientdata) !== originalHash) {
                    await updateClientData(flowId, JSON.stringify(JSON.parse(original.body.clientdata)), current.etag);
                }
                const restored = await getFlow(flowId);
                if (sha256(restored.body.clientdata) !== originalHash) {
                    failure = new Error(`CRITICAL: push failed AND rollback could not restore the original hash. Recovery file: ${directory}/original-clientdata.json`);
                }
            } catch (rollbackError) {
                failure = new Error(`CRITICAL: rollback failed: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
            }
        }
    }

    return {
        flowId,
        flowName: original.body.name,
        writeApplied,
        liveComparison,
        status: failure
            ? "FAILED_AND_ROLLED_BACK"
            : "PUSHED",
        failure: failure ? (failure instanceof Error ? failure.message : String(failure)) : null,
        directory,
    };
}

export async function undoPush(rawFlowId: string, options?: { confirmWrite?: string }): Promise<PushResult> {
    const confirm = options?.confirmWrite ?? process.env.CONFIRM_WRITE;
    if (confirm !== "YES") {
        throw new Error("Set CONFIRM_WRITE=YES to undo a push.");
    }
    return rollbackFlowPush(rawFlowId);
}

/**
 * Cœur de l'undo appelé par le contrôleur flow.rollback : annule le push
 * le plus récent et vérifie le hash de l'état restauré. La confirmation
 * d'écriture appartient au policy, pas au service.
 */
export async function rollbackFlowPush(rawFlowId: string): Promise<PushResult> {
    const flowId = parseFlowId(rawFlowId);
    const directory = flowDirectory(flowId);
    // find the most recent push record (no directory = nothing to undo)
    const entries: string[] = [];
    try {
        entries.push(...(await readdir(directory, { withFileTypes: true }))
            .filter((entry) => entry.isDirectory() && entry.name.startsWith("push-"))
            .map((entry) => entry.name));
    } catch (error) {
        if (!(error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT")) {
            throw error;
        }
    }
    const ordered = entries.toSorted().reverse();
    if (ordered.length === 0) {
        throw new OperatorError("FLOW_ROLLBACK_RECORD_MISSING", `No push record found for flow '${flowId}' — nothing to undo.`);
    }
    const lastPushDir = resolve(directory, ordered[0]);
    const undo = await readJsonFile<{ flowId: string; originalHash: string; originalClientdataPath: string }>(resolve(lastPushDir, "undo.json"));
    const originalDoc = await readJsonFile<unknown>(undo.originalClientdataPath);
    const payload = (originalDoc as { payload?: unknown }).payload ?? originalDoc;
    const originalClientdata = JSON.stringify(payload);
    const current = await getFlow(flowId);
    if (!current.etag) {
        throw new OperatorError("MISSING_ETAG", "Target flow has no ETag.");
    }
    const currentHash = sha256(current.body.clientdata);
    if (currentHash === undo.originalHash) {
        return { flowId, flowName: current.body.name, writeApplied: false, liveComparison: { equivalent: true, differences: [] }, status: "ROLLED_BACK", failure: null, directory: lastPushDir };
    }
    await updateClientData(flowId, originalClientdata, current.etag);
    const restored = await getFlow(flowId);
    if (sha256(restored.body.clientdata) !== undo.originalHash) {
        throw new Error("Undo failed: original hash was not restored.");
    }
    return { flowId, flowName: restored.body.name, writeApplied: true, liveComparison: { equivalent: true, differences: [] }, status: "ROLLED_BACK", failure: null, directory: lastPushDir };
}

export async function verifyFlow(rawFlowId: string, irPath: string): Promise<VerifyResult> {
    const flowId = parseFlowId(rawFlowId);
    const local = await loadLocalIR(irPath);
    const live = await getFlow(flowId);
    const liveIR = importFlowToIR(live.body.workflowid, live.body.name, live.body.clientdata);
    const comparison = compareSemanticIR(local, liveIR);
    return {
        flowId,
        flowName: live.body.name,
        equivalent: comparison.equivalent,
        differences: comparison.differences,
        liveEtag: live.etag,
        liveHash: sha256(live.body.clientdata),
        localHashSource: "local-ir",
    };
}

export function requireFlowIdFromEnvironment(): string {
    return getRequiredEnvironmentValue("FLOW_ID");
}
