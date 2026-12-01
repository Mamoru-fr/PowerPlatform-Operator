import type { IREdge, IRNode, OperatorIR } from "../ir/model.js";
import type { FlowRunStatus, PowerAutomateAction, PowerAutomateClientData, PowerAutomateDefinition } from "../power-automate/model.js";
import { DATAVERSE_API_ID, DEFAULT_DATAVERSE_REFERENCE } from "../bricks/dataverse/compiler.js";
import { compileTrigger } from "./bricks.js";
import type { CompileArtifact } from "./model.js";
import type { CompilerOptions } from "./options.js";
import { loadCompilerOptions } from "./options.js";
import { TRIGGER_BRICKS, validateCompilableIR } from "./validate.js";
import { powerAutomateName } from "./names.js";
import { operationMetadata } from "./metadata.js";
import { createContainerCompilerContext } from "./containers/context.js";
const SCHEMA = "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#";
function isTrigger(n: IRNode) {
    // Single source of truth — see TRIGGER_BRICKS in validate.ts.
    return TRIGGER_BRICKS.has(n.brick);
}
function preds(id: string, t: string, e: IREdge[]) {
    return e.filter(x => x.kind === "control" && x.to === id && x.from !== t);
}
function runAfter(e: IREdge[], names: Map<string, string>): Record<string, FlowRunStatus[]> {
    return Object.fromEntries(e.map(x => [names.get(x.from) ?? powerAutomateName(x.from), x.statuses?.length ? x.statuses as FlowRunStatus[] : ["Succeeded"]]));
}
function usesDv(ir: OperatorIR) {
    return ir.nodes.some(n => n.brick.startsWith("dataverse."));
}
function refs(ir: OperatorIR, o: CompilerOptions) {
    const references: Record<string, unknown> = {};
    const declared = ir.connections ?? {};
    // Dataverse : la connexion déclarée prime, sinon l'option dédiée, sinon Invoker.
    if (usesDv(ir)) {
        const name = o.dataverseConnectionReferenceName ?? DEFAULT_DATAVERSE_REFERENCE;
        const declaredLogical = declared[name];
        if (declaredLogical) {
            references[name] = { runtimeSource: "embedded", connection: { connectionReferenceLogicalName: declaredLogical }, api: { name } };
        } else {
            const fallback = { source: "Invoker", id: DATAVERSE_API_ID, api: { id: DATAVERSE_API_ID } };
            references[name] = o.dataverseConnectionReference ? JSON.parse(JSON.stringify(o.dataverseConnectionReference)) : fallback;
        }
    }
    for (const node of ir.nodes) {
        // Deux conventions d'authoring : node.connector (projection importer)
        // ou config.host (convention brick OpenAPI : connectionName + apiId).
        // La seconde doit produire les mêmes connectionReferences.
        let name = node.connector?.referenceName;
        let apiId = node.connector?.apiId;
        const host = (node.config as { host?: { connectionName?: string; apiId?: string } } | undefined)?.host;
        if (!name && typeof host?.connectionName === "string") {
            name = host.connectionName;
        }
        if (!apiId && typeof host?.apiId === "string") {
            apiId = host.apiId;
        }
        if (!name || !apiId || references[name]) {
            continue;
        }
        if (typeof declared[name] === "string") {
            // Forme solution (celle du package Odyssée réel) : la référence
            // de connexion branchée à l'ouverture du flow.
            references[name] = { runtimeSource: "embedded", connection: { connectionReferenceLogicalName: declared[name] }, api: { name } };
        } else {
            references[name] = { source: "Invoker", id: apiId, api: { id: apiId } };
        }
    }
    return references;
}
function triggerName(t: IRNode) {
    if (t.id.startsWith("trigger:"))
        return t.id.slice(8);
    if (t.id === "trigger")
        return "manual";
    return powerAutomateName(t.id);
}
export function compileIR(ir: OperatorIR, o: CompilerOptions = loadCompilerOptions()): CompileArtifact {
    const validation = validateCompilableIR(ir);
    if (!validation.valid)
        throw new Error(`IR is not compilable:\n${validation.issues.filter(i => i.level === "error").map(i => `- ${i.code}: ${i.message}`).join("\n")}`);
    const trigger = ir.nodes.find(isTrigger);
    if (!trigger)
        throw new Error("Supported trigger not found after validation.");
    const context = createContainerCompilerContext(ir, o);
    const contained = new Set(ir.edges.filter(e => e.kind === "contains").map(e => e.to));
    const roots = ir.nodes.filter(n => n.id !== trigger.id && !contained.has(n.id));
    const actions: Record<string, PowerAutomateAction> = {};
    for (const node of roots) {
        const name = context.names.get(node.id);
        if (!name)
            throw new Error(`Missing normalized name for '${node.id}'.`);
        actions[name] = { ...context.compileNode(node), metadata: context.metadata(node.id), runAfter: runAfter(preds(node.id, trigger.id, ir.edges), context.names) };
    }
    const definition: PowerAutomateDefinition = { $schema: SCHEMA, contentVersion: "1.0.0.0", parameters: { "$authentication": { defaultValue: {}, type: "SecureObject" }, "$connections": { defaultValue: {}, type: "Object" } }, triggers: { [triggerName(trigger)]: { ...compileTrigger(trigger, o), metadata: operationMetadata(trigger.id) } }, actions, outputs: {} };
    const clientDataObject: PowerAutomateClientData = { properties: { connectionReferences: refs(ir, o), definition }, schemaVersion: "1.0.0.0" };
    return { version: 1, source: { name: ir.metadata.name, sourceId: ir.metadata.sourceId }, clientdata: JSON.stringify(clientDataObject), clientDataObject, definition, report: { validation, nodeCount: ir.nodes.length, controlEdgeCount: ir.edges.filter(e => e.kind === "control").length, generatedAt: new Date().toISOString() } };
}