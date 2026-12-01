import { getRequiredEnvironmentValue } from "../core/environment.js";
import { OperatorError } from "../core/errors.js";
import { parseFlowId } from "../core/identifiers.js";
import { inspectFlowConnections } from "../connections/inspect.js";
import { resolveOpenApiHostTemplate } from "../connections/host-template.js";
import { clearRuntimeCompilerOptions, setRuntimeCompilerOptions } from "../compiler/options.js";
import { runCompilerProbe } from "./probe.js";
const DATAVERSE_API = "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps";
function requireDifferentFlows(target: string, donor: string): void {
    if (target.toLowerCase() === donor.toLowerCase())
        throw new OperatorError("PROBE_TARGET_MUST_DIFFER_FROM_REFERENCE_SOURCE", "The disposable probe target must differ from the Dataverse donor flow.");
}
function hostReferenceName(host: Record<string, unknown>): string | undefined {
    const value = host.connectionReferenceName ?? host.connectionName;
    return typeof value === "string" ? value : undefined;
}
export async function runDataverseCompilerProbe() {
    const targetFlowId = parseFlowId(getRequiredEnvironmentValue("FLOW_ID"));
    const donorFlowId = parseFlowId(getRequiredEnvironmentValue("DATAVERSE_REFERENCE_SOURCE_FLOW_ID"));
    requireDifferentFlows(targetFlowId, donorFlowId);
    const inspection = await inspectFlowConnections(donorFlowId);
    if (inspection.dataverse.length !== 1)
        throw new OperatorError("DATAVERSE_REFERENCE_AMBIGUOUS", `Expected exactly one donor Dataverse reference; found ${inspection.dataverse.length}.`);
    const donor = inspection.dataverse[0];
    const template = await resolveOpenApiHostTemplate(donorFlowId, "ListRecords");
    const host = template.host as unknown as Record<string, unknown>;
    if (typeof host.apiId !== "string" || host.apiId.toLowerCase() !== DATAVERSE_API.toLowerCase())
        throw new OperatorError("DATAVERSE_HOST_API_MISMATCH", `Donor ListRecords host apiId '${String(host.apiId ?? "")}' is not Dataverse.`);
    const ref = hostReferenceName(host);
    if (ref !== donor.referenceName)
        throw new OperatorError("DATAVERSE_HOST_REFERENCE_MISMATCH", `Donor host reference '${ref ?? ""}' does not match inspected reference '${donor.referenceName}'.`);
    if (Object.keys(donor.rawReference).length === 0)
        throw new OperatorError("DATAVERSE_RAW_REFERENCE_MISSING", "Donor Dataverse connection-reference payload is empty.");
    setRuntimeCompilerOptions({ dataverseConnectionReferenceName: donor.referenceName, dataverseConnectionReference: donor.rawReference, dataverseHostTemplate: template.host });
    console.log("Dataverse source-faithful preflight: READY");
    console.log(`Donor flow: ${donorFlowId}`);
    console.log(`Target flow: ${targetFlowId}`);
    console.log(`Reference key: ${donor.referenceName}`);
    console.log(`Host template operation: ${template.operationId}`);
    console.log(`Host template matched nodes: ${template.matchedNodes}`);
    console.log(`Host template: ${JSON.stringify(template.host)}`);
    console.log(`Raw reference keys: ${Object.keys(donor.rawReference).sort().join(", ")}`);
    try {
        return await runCompilerProbe();
    }
    finally {
        clearRuntimeCompilerOptions();
    }
}