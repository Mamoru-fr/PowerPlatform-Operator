import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../../core/config.js";
import { flowConnectionReferenceValue, resolveEnvironmentConnectionReference } from "../../connection-references/repository.js";
import { getOptionalEnvironmentValue, getRequiredEnvironmentValue, requireEnvironmentConfirmation } from "../../core/environment.js";
import { OperatorError } from "../../core/errors.js";
import { sha256 } from "../../core/hash.js";
import { parseFlowId } from "../../core/identifiers.js";
import { writeDiagnosticArtifact } from "../../security/artifact-policy.js";
import { getFlow, updateClientData } from "../../flows/repository.js";
import type { OperatorIR } from "../../ir/model.js";
import type { PowerAutomateAction, PowerAutomateClientData } from "../../power-automate/model.js";
import { compileIR } from "../../compiler/build.js";
import { powerAutomateName } from "../../compiler/names.js";
import { applyIntegrationParameterOverrides, isolateOpenApiAction, resolveEnvironmentParameters, resolveIntegrationResourceParameters, unresolvedDynamicParameters } from "./dependencies.js";

export interface IntegrationReport {
    version: 1;
    operationId: string;
    flowId: string;
    flowName: string;
    fixture: string;
    addedActionName: string;
    addedBrick: string;
    beforeHash: string;
    changedHash: string;
    restoredHash: string;
    nodeAdded: boolean;
    graphChanged: boolean;
    existingActionsPreserved: boolean;
    triggerPreserved: boolean;
    contractPreserved: boolean;
    connectionParameterPreserved: boolean;
    connectionReferencesPreserved: boolean;
    fixtureDependenciesSanitized: number;
    fixtureExternalDependenciesRemaining: number;
    environmentParameterKeysResolved: string[];
    resourceParameterKeysResolved: string[];
    resourceParameterSources: Record<string, string>;
    parameterOverrideKeys: string[];
    liveBindingsRefreshed: true;
    restoreVerified: boolean;
    flowExecuted: false;
    status: "PASSED_AND_RESTORED";
}
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
async function loadFixture(path: string): Promise<OperatorIR> {
    return JSON.parse(await readFile(resolve(path), "utf8")) as OperatorIR;
}
function requireAddedNode(ir: OperatorIR, nodeId: string) {
    const node = ir.nodes.find((item) => item.id === nodeId);
    if (!node) {
        throw new OperatorError("INTEGRATION_NODE_NOT_FOUND", `Fixture node '${nodeId}' was not found.`);
    }
    if (node.brick === "core.manualTrigger" || node.brick.endsWith("Trigger")) {
        throw new OperatorError("INTEGRATION_ACTION_REQUIRED", "integration:add accepts an action brick, not a trigger.");
    }
    return node;
}
function compiledAction(ir: OperatorIR, nodeId: string): PowerAutomateAction {
    const artifact = compileIR(ir);
    const name = powerAutomateName(nodeId);
    const action = artifact.definition.actions[name];
    if (!action) {
        throw new OperatorError("INTEGRATION_COMPILED_ACTION_MISSING", `Compiled action '${name}' was not found.`);
    }
    return structuredClone(action);
}
function clientdataObject(value: string): PowerAutomateClientData {
    return JSON.parse(value) as PowerAutomateClientData;
}
function actionNames(root: PowerAutomateClientData): string[] {
    return Object.keys(root.properties.definition.actions).sort();
}
function triggerSignature(root: PowerAutomateClientData): string {
    return JSON.stringify(root.properties.definition.triggers);
}
function contractSignature(action: PowerAutomateAction): string {
    const inputs = isRecord(action.inputs) ? action.inputs : {};
    const host = isRecord(inputs.host) ? inputs.host : {};
    const parameters = isRecord(inputs.parameters) ? inputs.parameters : {};
    return JSON.stringify({
        type: action.type,
        operationId: host.operationId,
        apiId: host.apiId,
        parameterKeys: Object.keys(parameters).sort(),
        runtimeConfiguration: action.runtimeConfiguration,
    });
}
function assertDisposableTarget(): void {
    requireEnvironmentConfirmation("CONFIRM_WRITE");
    requireEnvironmentConfirmation("CONFIRM_INTEGRATION_ADD");
    requireEnvironmentConfirmation("INTEGRATION_TARGET_ASSERT_DISPOSABLE");
}

export interface IntegrationAddContext {
    flowId: string;
    expectedFlowName: string;
    /** Fixture IR en objet — l'IA MCP n'a pas de disque. */
    fixture: OperatorIR;
    /** Nœud de l'IR à compiler et ajouter (une action, pas un trigger). */
    nodeId: string;
    /** Action existante du flow live après laquelle la nouvelle s'exécute. */
    afterAction: string;
    parameterOverrides?: Record<string, unknown>;
    solutionId?: string;
    connectionReferenceLogicalName?: string;
    /** Étiquette du fixture dans le rapport (chemin CLI ou « inline »). */
    fixtureLabel?: string;
}

function parseParameterOverridesEnv(): Record<string, unknown> {
    const rawOverrides = getOptionalEnvironmentValue("INTEGRATION_PARAMETER_OVERRIDES");
    if (!rawOverrides) {
        return {};
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawOverrides);
    }
    catch {
        throw new OperatorError("INTEGRATION_PARAMETER_OVERRIDES_INVALID_JSON", "INTEGRATION_PARAMETER_OVERRIDES must be a JSON object.");
    }
    if (!isRecord(parsed)) {
        throw new OperatorError("INTEGRATION_PARAMETER_OVERRIDES_INVALID", "INTEGRATION_PARAMETER_OVERRIDES must be a JSON object.");
    }
    return parsed;
}

export async function runIntegrationAddProbe(): Promise<IntegrationReport> {
    assertDisposableTarget();
    const fixturePath = getRequiredEnvironmentValue("INTEGRATION_FIXTURE");
    return runIntegrationAddProbeFromContext({
        flowId: getRequiredEnvironmentValue("FLOW_ID"),
        expectedFlowName: getRequiredEnvironmentValue("EXPECTED_FLOW_NAME"),
        fixture: await loadFixture(fixturePath),
        nodeId: getRequiredEnvironmentValue("INTEGRATION_NODE_ID"),
        afterAction: getRequiredEnvironmentValue("INTEGRATION_AFTER_ACTION"),
        parameterOverrides: parseParameterOverridesEnv(),
        solutionId: getOptionalEnvironmentValue("SOLUTION_ID") ?? undefined,
        connectionReferenceLogicalName: getOptionalEnvironmentValue("CONNECTION_REFERENCE_LOGICAL_NAME") ?? undefined,
        fixtureLabel: fixturePath,
    });
}

/**
 * Cœur du probe d'intégration appelé par le contrôleur integration.add : la
 * confirmation d'écriture appartient au policy (application/policy.ts).
 * Ajoute l'action compilée au flow live, vérifie le read-back, puis
 * restaure l'état d'origine — le tout dans la même invocation.
 */
export async function runIntegrationAddProbeFromContext(context: IntegrationAddContext): Promise<IntegrationReport> {
    const flowId = parseFlowId(context.flowId);
    const fixture = context.fixture;
    const node = requireAddedNode(fixture, context.nodeId);
    const anchor = context.afterAction;
    const compiledGenerated = compiledAction(fixture, node.id);
    // Resolve live environment values before donor dependency sanitization.
    // Otherwise parameters('schemaName') can be replaced by TEST_VALUE before
    // the environment-variable provider has a chance to resolve them.
    const environmentResolved = await resolveEnvironmentParameters(compiledGenerated);
    const isolation = isolateOpenApiAction(environmentResolved.action);
    if (isolation.remaining.length > 0) {
        throw new OperatorError(
            "INTEGRATION_EXTERNAL_DEPENDENCIES_REMAIN",
            `Fixture action still references external flow context: ${isolation.remaining.map((item) => `${item.kind}:${item.target}`).join(", ")}.`,
            { dependencies: isolation.remaining },
        );
    }
    const overrides = context.parameterOverrides ?? {};
    const resourceResolved = await resolveIntegrationResourceParameters(
        isolation.action,
        new Set(Object.keys(overrides)),
    );
    const overrideResult = applyIntegrationParameterOverrides(resourceResolved.action, overrides);
    const unresolvedParameters = unresolvedDynamicParameters(overrideResult.action);
    if (unresolvedParameters.length > 0) {
        throw new OperatorError(
            "INTEGRATION_DYNAMIC_PARAMETERS_UNRESOLVED",
            `Integration action still contains unresolved dynamic parameter(s): ${unresolvedParameters.join(", ")}. Set INTEGRATION_PARAMETER_OVERRIDES.`,
            { parameterKeys: unresolvedParameters },
        );
    }
    const generated = overrideResult.action;
    const addedActionName = powerAutomateName(node.id);
    const original = await getFlow(flowId);
    if (original.body.name !== context.expectedFlowName) {
        throw new OperatorError("FLOW_IDENTITY_MISMATCH", `Expected '${context.expectedFlowName}', got '${original.body.name}'.`);
    }
    if (!original.etag) {
        throw new OperatorError("MISSING_ETAG", "Integration target has no ETag.");
    }
    const before = clientdataObject(original.body.clientdata);
    if (!before.properties.definition.actions[anchor]) {
        throw new OperatorError("INTEGRATION_ANCHOR_NOT_FOUND", `Existing action '${anchor}' was not found.`);
    }
    if (before.properties.definition.actions[addedActionName]) {
        throw new OperatorError("INTEGRATION_ACTION_ALREADY_EXISTS", `Action '${addedActionName}' already exists.`);
    }
    const beforeActions = actionNames(before);
    const beforeTrigger = triggerSignature(before);
    const changed = structuredClone(before);
    generated.runAfter = { [anchor]: ["Succeeded"] };
    const compiled = compileIR(fixture).clientDataObject;
    const generatedInputs = isRecord(generated.inputs) ? generated.inputs : {};
    const generatedHost = isRecord(generatedInputs.host) ? generatedInputs.host : {};
    const connectorId = typeof generatedHost.apiId === "string" ? generatedHost.apiId : "";
    if (!connectorId) {
        throw new OperatorError("INTEGRATION_CONNECTOR_ID_MISSING", "Compiled action does not expose host.apiId.");
    }
    const binding = await resolveEnvironmentConnectionReference({
        connectorId,
        solutionId: context.solutionId,
        logicalName: context.connectionReferenceLogicalName,
    });
    generatedHost.connectionName = binding.logicalName;
    delete generatedHost.connectionReferenceName;
    generatedInputs.host = generatedHost;
    generated.inputs = generatedInputs;
    const connectionParameter = compiled.properties.definition.parameters["$connections"];
    if (connectionParameter !== undefined) {
        changed.properties.definition.parameters["$connections"] = structuredClone(connectionParameter);
    }
    changed.properties.connectionReferences[binding.logicalName] = flowConnectionReferenceValue(binding);
    changed.properties.definition.actions[addedActionName] = generated;
    const operationId = `integration-add-${randomUUID()}`;
    const directory = resolve(config.outputDir, "integration-probes", operationId);
    await mkdir(directory, { recursive: true });
    await writeDiagnosticArtifact(resolve(directory, "before.json"), before);
    await writeDiagnosticArtifact(resolve(directory, "candidate.json"), changed);
    const beforeHash = sha256(original.body.clientdata);
    let changedHash = "";
    let restoredHash = "";
    let wrote = false;
    let probeFailure: unknown = null;
    try {
        await updateClientData(flowId, JSON.stringify(changed), original.etag);
        wrote = true;
        const live = await getFlow(flowId);
        if (!live.etag) {
            throw new OperatorError("MISSING_INTEGRATION_ETAG", "Changed integration target has no ETag.");
        }
        const readback = clientdataObject(live.body.clientdata);
        await writeDiagnosticArtifact(resolve(directory, "readback.json"), readback);
        changedHash = sha256(live.body.clientdata);
        const added = readback.properties.definition.actions[addedActionName];
        const nodeAdded = Boolean(added);
        const graphChanged = changedHash !== beforeHash && actionNames(readback).length === beforeActions.length + 1;
        const existingActionsPreserved = beforeActions.every((name) => Boolean(readback.properties.definition.actions[name]));
        const triggerPreserved = triggerSignature(readback) === beforeTrigger;
        const contractPreserved = Boolean(added) && contractSignature(added) === contractSignature(generated);
        const connectionParameterPreserved = compiled.properties.definition.parameters["$connections"] === undefined ||
            readback.properties.definition.parameters["$connections"] !== undefined;
        const connectionReferencesPreserved = readback.properties.connectionReferences[binding.logicalName] !== undefined;
        if (!nodeAdded || !graphChanged || !existingActionsPreserved || !triggerPreserved || !contractPreserved || !connectionParameterPreserved || !connectionReferencesPreserved) {
            throw new OperatorError("INTEGRATION_READBACK_MISMATCH", "Microsoft read-back does not match the expected single-action integration.", {
                nodeAdded,
                graphChanged,
                existingActionsPreserved,
                triggerPreserved,
                contractPreserved,
                connectionParameterPreserved,
                connectionReferencesPreserved,
            });
        }
        await updateClientData(flowId, original.body.clientdata, live.etag);
        wrote = false;
        const restored = await getFlow(flowId);
        restoredHash = sha256(restored.body.clientdata);
        const restoreVerified = restoredHash === beforeHash;
        if (!restoreVerified) {
            throw new OperatorError("INTEGRATION_RESTORE_HASH_MISMATCH", "Original flow hash was not restored.", { directory });
        }
        const report: IntegrationReport = {
            version: 1,
            operationId,
            flowId,
            flowName: original.body.name,
            fixture: context.fixtureLabel ?? "inline-ir",
            addedActionName,
            addedBrick: node.brick,
            beforeHash,
            changedHash,
            restoredHash,
            nodeAdded,
            graphChanged,
            existingActionsPreserved,
            triggerPreserved,
            contractPreserved,
            connectionParameterPreserved,
            connectionReferencesPreserved,
            fixtureDependenciesSanitized: isolation.sanitized.length,
            fixtureExternalDependenciesRemaining: isolation.remaining.length,
            environmentParameterKeysResolved: environmentResolved.resolvedKeys,
            resourceParameterKeysResolved: resourceResolved.resolvedKeys,
            resourceParameterSources: resourceResolved.sources,
            parameterOverrideKeys: overrideResult.overriddenKeys,
            liveBindingsRefreshed: true,
            restoreVerified,
            flowExecuted: false,
            status: "PASSED_AND_RESTORED",
        };
        await writeDiagnosticArtifact(resolve(directory, "report.json"), report);
        return report;
    }
    catch (probeError) {
        probeFailure = probeError;
    }

    // Emergency restore — formerly a finally (oxlint no-unsafe-finally):
    // runs only when the write was applied and the normal restore was not
    // reached. A failed emergency restore throws CRITICAL, masking the
    // original error on purpose; otherwise the original error propagates.
    if (wrote) {
        const current = await getFlow(flowId);
        if (!current.etag) {
            throw new OperatorError("CRITICAL_INTEGRATION_RESTORE_FAILURE", "Failure occurred after write and current ETag is unavailable.", { directory });
        }
        await updateClientData(flowId, original.body.clientdata, current.etag);
        const restored = await getFlow(flowId);
        if (sha256(restored.body.clientdata) !== beforeHash) {
            throw new OperatorError("CRITICAL_INTEGRATION_RESTORE_FAILURE", "Failure occurred and emergency restore hash verification failed.", { directory });
        }
    }

    throw probeFailure;
}