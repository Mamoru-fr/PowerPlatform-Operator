import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { getErrorMessage, OperatorError, } from "../core/errors.js";
import { getRequiredEnvironmentValue, requireEnvironmentConfirmation, } from "../core/environment.js";
import { sha256 } from "../core/hash.js";
import { parseFlowId } from "../core/identifiers.js";
import { readJsonFile } from "../core/json.js";
import { writeDiagnosticArtifact } from "../security/artifact-policy.js";
import { config } from "../core/config.js";
import { getFlow, updateClientData, } from "../flows/repository.js";
import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";
import { compileIR } from "../compiler/build.js";
import { compareSemanticIR, roundtripIR, } from "../compiler/roundtrip.js";
interface ProbeLiveComparison {
    equivalent: boolean;
    differences: string[];
}
export interface ProbeReport {
    operationId: string;
    flowId: string;
    flowName: string;
    directory: string;
    localRoundtrip: boolean;
    writeApplied: boolean;
    liveComparison: ProbeLiveComparison | null;
    rollbackVerified: boolean;
    originalHash: string;
    status: "PASSED_AND_ROLLED_BACK" | "FAILED_AND_ROLLED_BACK";
    failure: string | null;
}
export interface CompilerProbeContext {
    flowId: string;
    expectedFlowName: string;
    ir: OperatorIR;
}
function loadProbeContext(): Promise<CompilerProbeContext> {
    requireEnvironmentConfirmation("CONFIRM_WRITE");
    requireEnvironmentConfirmation("CONFIRM_PROBE_ROLLBACK");
    const flowId = getRequiredEnvironmentValue("FLOW_ID");
    const expectedFlowName = getRequiredEnvironmentValue("EXPECTED_FLOW_NAME");
    const irPath = getRequiredEnvironmentValue("IR_FILE");
    return readJsonFile<OperatorIR>(irPath).then((ir) => ({
        flowId,
        expectedFlowName,
        ir,
    }));
}
async function verifyRollback(flowId: string, originalClientData: string, originalHash: string): Promise<boolean> {
    const current = await getFlow(flowId);
    if (!current.etag) {
        throw new OperatorError("MISSING_ROLLBACK_ETAG", "Missing ETag before mandatory rollback.", { flowId });
    }
    await updateClientData(flowId, originalClientData, current.etag);
    const restored = await getFlow(flowId);
    return sha256(restored.body.clientdata) === originalHash;
}
export async function runCompilerProbe(): Promise<ProbeReport> {
    return runCompilerProbeFromContext(await loadProbeContext());
}

/**
 * Cœur du probe appelé par le contrôleur compile.probe : la confirmation
 * d'écriture appartient au policy (application/policy.ts) — le contexte
 * entre en objet (l'IA MCP n'a pas de disque). Le probe écrit, vérifie le
 * read-back, puis roule arrière dans le même appel.
 */
export async function runCompilerProbeFromContext(context: CompilerProbeContext): Promise<ProbeReport> {
    const flowId = parseFlowId(context.flowId);
    const localRoundtrip = roundtripIR(context.ir);
    if (!localRoundtrip.equivalent) {
        throw new OperatorError("LOCAL_ROUNDTRIP_FAILED", localRoundtrip.differences.join("; "));
    }
    const original = await getFlow(flowId);
    if (original.body.name !== context.expectedFlowName) {
        throw new OperatorError("FLOW_IDENTITY_MISMATCH", `Expected '${context.expectedFlowName}', got '${original.body.name}'.`, { flowId: flowId });
    }
    if (!original.etag) {
        throw new OperatorError("MISSING_ETAG", "Target flow has no ETag.", { flowId: flowId });
    }
    const operationId = `compile-probe-${randomUUID()}`;
    const directory = resolve(config.outputDir, "compiler-probes", operationId);
    await mkdir(directory, { recursive: true });
    const compiled = compileIR(context.ir);
    const originalHash = sha256(original.body.clientdata);
    await writeDiagnosticArtifact(resolve(directory, "original-clientdata.json"), JSON.parse(original.body.clientdata));
    await writeDiagnosticArtifact(resolve(directory, "compiled-clientdata.json"), compiled.clientDataObject);
    let writeApplied = false;
    let rollbackVerified = false;
    let failure: unknown = null;
    let liveComparison: ProbeLiveComparison | null = null;
    try {
        await updateClientData(flowId, compiled.clientdata, original.etag);
        writeApplied = true;
        const readBack = await getFlow(flowId);
        const liveIR = importFlowToIR(readBack.body.workflowid, readBack.body.name, readBack.body.clientdata);
        const comparison = compareSemanticIR(context.ir, liveIR);
        liveComparison = {
            equivalent: comparison.equivalent,
            differences: comparison.differences,
        };
        await writeDiagnosticArtifact(resolve(directory, "live-readback-clientdata.json"), JSON.parse(readBack.body.clientdata));
        await writeDiagnosticArtifact(resolve(directory, "live-readback-ir.json"), liveIR);
        if (!comparison.equivalent) {
            throw new OperatorError("LIVE_SEMANTIC_MISMATCH", comparison.differences.join("; "));
        }
    }
    catch (error) {
        failure = error;
    }
    // mandatory rollback — always runs, success or failure. Kept out of a
    // finally block: a throw here must surface as the failure, never mask
    // the original one (oxlint no-unsafe-finally).
    if (writeApplied) {
      try {
        rollbackVerified = await verifyRollback(flowId, original.body.clientdata, originalHash);
        if (!rollbackVerified) {
          throw new OperatorError("ROLLBACK_HASH_MISMATCH", "Original clientdata hash was not restored.");
        }
      } catch (rollbackError) {
        rollbackVerified = false;
        failure = new OperatorError(
          "CRITICAL_ROLLBACK_FAILURE",
          getErrorMessage(rollbackError),
          { recoveryPath: resolve(directory, "original-clientdata.json") },
        );
      }
    }
    const report: ProbeReport = {
        operationId,
        flowId: flowId,
        flowName: original.body.name,
        directory,
        localRoundtrip: localRoundtrip.equivalent,
        writeApplied,
        liveComparison,
        rollbackVerified,
        originalHash,
        status: failure
            ? "FAILED_AND_ROLLED_BACK"
            : "PASSED_AND_ROLLED_BACK",
        failure: failure
            ? getErrorMessage(failure)
            : null,
    };
    const reportPath = resolve(directory, "probe-report.json");
    await writeDiagnosticArtifact(reportPath, report);
    if (failure) {
        throw new OperatorError("COMPILER_PROBE_FAILED", report.failure ?? "Compiler probe failed.", {
            rollbackVerified,
            reportPath,
        });
    }
    return report;
}