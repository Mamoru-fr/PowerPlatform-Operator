import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { config } from "../core/config.js";
import { getOptionalEnvironmentValue } from "../core/environment.js";
import { parseSolutionId } from "../core/identifiers.js";
import { allPages } from "../dataverse/paging.js";
import { getFlow } from "../flows/repository.js";
import { getOpenApiConnectionInputs } from "../power-automate/guards.js";
import { indexFlowSource } from "../power-automate/source-index.js";
import type { PowerAutomateAction } from "../power-automate/model.js";
import type { DonorOperationGroup, DonorOperationSample, DonorScanError, DonorSourceMode } from "./model.js";

interface SolutionWorkflowComponent {
    objectid?: string;
}
interface ScanInput {
    source: string;
    clientdata: string;
    flowId?: string;
    flowName?: string;
}
interface CollectedSample {
    sample: DonorOperationSample;
    action: PowerAutomateAction;
}
interface ScanCounters {
    scannedFiles: number;
    scannedFlows: number;
}
async function jsonFiles(directory: string): Promise<string[]> {
    const result: string[] = [];
    let entries;
    try {
        entries = await readdir(directory, { withFileTypes: true });
    }
    catch {
        return result;
    }
    for (const entry of entries) {
        const path = resolve(directory, entry.name);
        if (entry.isDirectory()) {
            result.push(...await jsonFiles(path));
        }
        else if (entry.name.toLowerCase().endsWith(".json")) {
            result.push(path);
        }
    }
    return result;
}
function connectorName(apiId: string, reference: string): string {
    const signature = `${apiId} ${reference}`.toLowerCase();
    if (signature.includes("commondataserviceforapps") || signature.includes("dataverse")) {
        return "dataverse";
    }
    if (signature.includes("sharepoint")) {
        return "sharepoint";
    }
    if (signature.includes("teams")) {
        return "teams";
    }
    if (signature.includes("office365") || signature.includes("outlook")) {
        return "outlook";
    }
    return "microsoft";
}
function findClientdata(value: unknown): string | null {
    if (!value || typeof value !== "object") {
        return null;
    }
    const record = value as Record<string, unknown>;
    if (record.properties && typeof record.properties === "object") {
        const properties = record.properties as Record<string, unknown>;
        if (properties.definition) {
            return JSON.stringify(record);
        }
    }
    if (typeof record.clientdata === "string") {
        return record.clientdata;
    }
    if (record.body && typeof record.body === "object") {
        const body = record.body as Record<string, unknown>;
        if (typeof body.clientdata === "string") {
            return body.clientdata;
        }
    }
    return null;
}
function collectSamples(input: ScanInput): CollectedSample[] {
    const index = indexFlowSource(input.clientdata);
    const result: CollectedSample[] = [];
    for (const sourceNode of index.map.values()) {
        const inputs = getOpenApiConnectionInputs(sourceNode.value);
        if (!inputs) {
            continue;
        }
        const apiId = String(inputs.host.apiId ?? "");
        const reference = String(inputs.host.connectionReferenceName ?? inputs.host.connectionName ?? "");
        result.push({
            sample: {
                source: input.source,
                flowId: input.flowId,
                flowName: input.flowName,
                path: sourceNode.path,
                type: sourceNode.value.type,
                connector: connectorName(apiId, reference),
                operationId: String(inputs.host.operationId ?? ""),
                parameterKeys: Object.keys(inputs.parameters).sort(),
            },
            action: sourceNode.value,
        });
    }
    return result;
}
async function directoryInputs(directory: string, errors: DonorScanError[]): Promise<{ inputs: ScanInput[]; counters: ScanCounters }> {
    const files = await jsonFiles(directory);
    const inputs: ScanInput[] = [];
    for (const file of files) {
        try {
            const parsed = JSON.parse(await readFile(file, "utf8")) as unknown;
            const clientdata = findClientdata(parsed);
            if (!clientdata) {
                continue;
            }
            inputs.push({ source: relative(directory, file), clientdata });
        }
        catch (error) {
            errors.push({ source: file, message: error instanceof Error ? error.message : String(error) });
        }
    }
    return { inputs, counters: { scannedFiles: files.length, scannedFlows: 0 } };
}
async function solutionInputs(solutionId: string, errors: DonorScanError[]): Promise<{ inputs: ScanInput[]; counters: ScanCounters }> {
    const components = await allPages<SolutionWorkflowComponent>(
        "solutioncomponents?$select=objectid" +
        `&$filter=_solutionid_value eq ${solutionId} and componenttype eq 29`,
    );
    const flowIds = [...new Set(components.map((item) => item.objectid).filter((value): value is string => Boolean(value)))];
    const inputs: ScanInput[] = [];
    for (const flowId of flowIds) {
        try {
            const live = await getFlow(flowId);
            inputs.push({
                source: `flow:${live.body.workflowid}`,
                flowId: live.body.workflowid,
                flowName: live.body.name,
                clientdata: live.body.clientdata,
            });
        }
        catch (error) {
            errors.push({ source: `flow:${flowId}`, message: error instanceof Error ? error.message : String(error) });
        }
    }
    return { inputs, counters: { scannedFiles: 0, scannedFlows: flowIds.length } };
}
function safeName(value: string): string {
    return value.replace(/[^A-Za-z0-9._-]+/g, "_") || "unknown";
}
async function writeRepresentatives(output: string, groups: DonorOperationGroup[], representatives: Map<string, PowerAutomateAction>): Promise<void> {
    const directory = resolve(output, "representatives");
    await mkdir(directory, { recursive: true });
    for (const group of groups) {
        const action = representatives.get(group.key);
        if (!action) {
            continue;
        }
        const fileName = `${safeName(group.connector)}.${safeName(group.operationId || "unknown")}.${safeName(group.type)}.json`;
        group.representativeFile = `representatives/${fileName}`;
        await writeFile(resolve(directory, fileName), JSON.stringify(action, null, 2), "utf8");
    }
}
function createGroups(collected: CollectedSample[]): { groups: DonorOperationGroup[]; representatives: Map<string, PowerAutomateAction> } {
    const byKey = new Map<string, DonorOperationGroup>();
    const representatives = new Map<string, PowerAutomateAction>();
    for (const item of collected) {
        const sample = item.sample;
        const key = `${sample.connector}|${sample.operationId}|${sample.type}`;
        const group = byKey.get(key) ?? {
            key,
            connector: sample.connector,
            operationId: sample.operationId,
            type: sample.type,
            count: 0,
            parameterKeys: [],
            samples: [],
        };
        group.count += 1;
        group.parameterKeys = [...new Set([...group.parameterKeys, ...sample.parameterKeys])].sort();
        if (group.samples.length < 10) {
            group.samples.push(sample);
        }
        byKey.set(key, group);
        if (!representatives.has(key)) {
            representatives.set(key, item.action);
        }
    }
    return {
        groups: [...byKey.values()].sort((left, right) => left.key.localeCompare(right.key)),
        representatives,
    };
}
function sourceMode(): DonorSourceMode {
    const configured = getOptionalEnvironmentValue("DONOR_SOURCE")?.toUpperCase();
    if (!configured || configured === "DIRECTORY") {
        return "DIRECTORY";
    }
    if (configured === "SOLUTION") {
        return "SOLUTION";
    }
    throw new Error(`Unsupported DONOR_SOURCE '${configured}'. Expected DIRECTORY or SOLUTION.`);
}
export async function scanDonors() {
    const mode = sourceMode();
    const errors: DonorScanError[] = [];
    let sourceDescription: string;
    let loaded;
    if (mode === "SOLUTION") {
        const rawSolutionId = getOptionalEnvironmentValue("SOLUTION_ID");
        if (!rawSolutionId) {
            throw new Error("Missing SOLUTION_ID for DONOR_SOURCE=SOLUTION.");
        }
        const solutionId = parseSolutionId(rawSolutionId);
        sourceDescription = `solution:${solutionId}`;
        loaded = await solutionInputs(solutionId, errors);
    }
    else {
        const directory = getOptionalEnvironmentValue("DONOR_DIRECTORY") ?? resolve(config.outputDir, "snapshots");
        sourceDescription = directory;
        loaded = await directoryInputs(directory, errors);
    }
    const collected: CollectedSample[] = [];
    for (const input of loaded.inputs) {
        try {
            collected.push(...collectSamples(input));
        }
        catch (error) {
            errors.push({ source: input.source, message: error instanceof Error ? error.message : String(error) });
        }
    }
    const { groups, representatives } = createGroups(collected);
    const output = resolve(config.outputDir, "donors");
    await mkdir(output, { recursive: true });
    await writeRepresentatives(output, groups, representatives);
    const report = {
        version: 2,
        sourceMode: mode,
        source: sourceDescription,
        scannedFiles: loaded.counters.scannedFiles,
        scannedFlows: loaded.counters.scannedFlows,
        parsedClientdata: loaded.inputs.length,
        matchedActions: collected.length,
        errorCount: errors.length,
        errors,
        groups,
    };
    await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2), "utf8");
    const rows = groups.map((group) => `${group.connector.padEnd(12)} ${group.operationId.padEnd(36)} ${String(group.count).padStart(4)} ${group.type}`);
    const text = [
        `Source mode: ${mode}`,
        `Source: ${sourceDescription}`,
        `Scanned files: ${report.scannedFiles}`,
        `Scanned flows: ${report.scannedFlows}`,
        `Parsed clientdata: ${report.parsedClientdata}`,
        `Matched actions: ${report.matchedActions}`,
        `Errors: ${report.errorCount}`,
        "",
        ...rows,
        "",
    ].join("\n");
    await writeFile(resolve(output, "report.txt"), text, "utf8");
    return { output, report, text };
}