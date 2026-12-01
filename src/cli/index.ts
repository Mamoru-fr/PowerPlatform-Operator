import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runCommand } from "../application/run.js";
import { flowPlanCommand } from "../application/controllers/flow-plan.js";
import type { FlowPlanInput, FlowPlanOutput } from "../application/controllers/flow-plan.js";
import { config } from "../lib/core/config.js";
import { getFlow } from "../lib/flows/repository.js";
import { parseFlow } from "../lib/flows/model.js";
import { inspectSolution, listResource, searchAll, } from "../lib/resources.js";
import { saveExecution } from "../lib/core/output.js";
import { exploreSolution } from "../lib/solution-explorer.js";
import { saveFlowContext, saveSolutionContext, } from "../lib/context.js";
import { applyOperation, plan, rollbackOperation, } from "../lib/operations/service.js";
import { pullFlow, pushFlow, undoPush, verifyFlow, } from "../lib/flows/code-first.js";
import { importFlowToIR } from "../lib/ir/importer.js";
import { validateIR } from "../lib/ir/validator.js";
import { bricks } from "../lib/bricks/sdk.js";
import { inspectConnectors } from "../lib/connectors/inspect.js";
import { decodeAccessTokenClaims, describeAccount, resolveCredential } from "../lib/auth/identity.js";
import { buildWorkspaceGraph } from "../lib/workspace/graph.js";
const [domain, command] = process.argv.slice(2);
function required(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`Missing ${name}.`);
    }
    return value;
}
function getConsoleLimit(): number {
    const parsed = Number(process.env.CONSOLE_LIMIT ?? 50);
    if (!Number.isFinite(parsed)) {
        return 50;
    }
    return Math.max(1, parsed);
}
function printUsage(): never {
    throw new Error([
        "Unknown command.",
        "",
        "Available commands:",
        "",
        "Discovery:",
        "  flow list",
        "  solution list",
        "  webresource list",
        "  component list",
        "  search list",
        "",
        "Flow:",
        "  flow inspect",
        "  flow graph",
        "  flow plan",
        "  flow apply",
        "  flow rollback",
        "",
        "Solution:",
        "  solution inspect",
        "  solution explore",
        "  solution context",
        "",
        "Operator IR:",
        "  ir import",
        "  ir validate",
        "",
        "Brick SDK:",
        "  brick list",
    ].join("\n"));
}
async function handleBrickCommand(): Promise<boolean> {
    if (domain !== "brick") {
        return false;
    }
    if (command === "list") {
        console.table(bricks.map(({ powerAutomateTypes, ...brick }) => ({
            ...brick,
            types: powerAutomateTypes.join(", "),
        })));
        return true;
    }
    printUsage();
}
async function handleConnectorCommand(): Promise<boolean> {
    if (domain !== "connector" || command !== "inspect")
        return false;
    const flow = await getFlow(required("FLOW_ID"));
    const report = inspectConnectors(flow.body.clientdata);
    const directory = resolve(config.outputDir, "connectors");
    await mkdir(directory, { recursive: true });
    const outputPath = resolve(directory, `${flow.body.workflowid}.json`);
    await writeFile(outputPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`Connector report: ${outputPath}`);
    console.table(report.connectors.map(x => ({ path: x.path, connector: x.recognized?.connector.connectorName, operation: x.recognized?.connector.operationId, brick: x.recognized?.brick, risk: x.recognized?.risk })));
    return true;
}
async function handleWorkspaceCommand(): Promise<boolean> {
    if (domain !== "workspace" || command !== "graph")
        return false;
    const flow = await getFlow(required("FLOW_ID"));
    const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
    const graph = buildWorkspaceGraph(ir);
    const directory = resolve(config.outputDir, "workspace");
    await mkdir(directory, { recursive: true });
    const outputPath = resolve(directory, `${flow.body.workflowid}.json`);
    await writeFile(outputPath, JSON.stringify(graph, null, 2), "utf8");
    console.log(`Workspace graph: ${outputPath}`);
    console.log(JSON.stringify(graph.summary, null, 2));
    return true;
}
async function handleIRCommand(): Promise<boolean> {
    if (domain !== "ir") {
        return false;
    }
    if (command === "import") {
        const flowId = required("FLOW_ID");
        const flow = await getFlow(flowId);
        const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
        const validation = validateIR(ir);
        const directory = resolve(config.outputDir, "ir");
        await mkdir(directory, {
            recursive: true,
        });
        const outputPath = resolve(directory, `${flow.body.workflowid}.json`);
        await writeFile(outputPath, JSON.stringify(ir, null, 2), "utf8");
        console.log(`IR: ${outputPath}`);
        console.log(JSON.stringify(validation, null, 2));
        return true;
    }
    if (command === "validate") {
        const inputPath = required("IR_FILE");
        const content = await readFile(inputPath, "utf8");
        const ir = JSON.parse(content);
        console.log(JSON.stringify(validateIR(ir), null, 2));
        return true;
    }
    printUsage();
}
async function handleListCommand(): Promise<boolean> {
    const supportedDomains = [
        "flow",
        "solution",
        "webresource",
        "component",
    ];
    if (command !== "list" ||
        !supportedDomains.includes(domain)) {
        return false;
    }
    const rows = await listResource(domain as "flow" | "solution" | "webresource" | "component");
    const outputDirectory = await saveExecution(`${domain}-list`, rows, {
        environment: config.baseUrl,
    });
    const limit = getConsoleLimit();
    console.log(`Found ${rows.length} ${domain}(s). ` +
        `Complete output: ${outputDirectory}`);
    console.table(rows.slice(0, limit));
    if (rows.length > limit) {
        console.log(`Console limited to ${limit}/${rows.length}. ` +
            "Full JSON and NDJSON are in the execution folder.");
    }
    return true;
}
async function handleSearchCommand(): Promise<boolean> {
    if (domain !== "search" ||
        command !== "list") {
        return false;
    }
    const term = required("SEARCH");
    const grouped = await searchAll(term);
    const rows = Object
        .values(grouped)
        .flat() as Record<string, unknown>[];
    const outputDirectory = await saveExecution("global-search", rows, {
        term,
        environment: config.baseUrl,
    });
    console.log(`Found ${rows.length} result(s) across resources. ` + `Complete output: ${outputDirectory}`);
    console.table(rows
        .slice(0, getConsoleLimit())
        .map((row) => {
            const { raw: _raw, ...result } = row;
            return result;
        }));
    return true;
}
async function handleSolutionCommand(): Promise<boolean> {
    if (domain !== "solution") {
        return false;
    }
    if (command === "inspect") {
        const solutionId = required("SOLUTION_ID");
        const solution = await inspectSolution(solutionId);
        console.log(JSON.stringify(solution, null, 2));
        return true;
    }
    if (command === "explore") {
        const solutionId = required("SOLUTION_ID");
        const result = await exploreSolution(solutionId);
        console.log(`Complete solution exploration: ${result.dir}`);
        console.log(JSON.stringify(result.summary, null, 2));
        return true;
    }
    if (command === "context") {
        const solutionId = required("SOLUTION_ID");
        const result = await saveSolutionContext(solutionId);
        console.log(`Solution context: ${result.dir}`);
        console.log(JSON.stringify(result.context, null, 2));
        return true;
    }
    return false;
}
async function handleFlowCommand(): Promise<boolean> {
    if (domain !== "flow") {
        return false;
    }
    if (command === "inspect") {
        const flowId = required("FLOW_ID");
        const result = await getFlow(flowId);
        const root = parseFlow(result.body.clientdata);
        const triggers = Object.keys(root.properties.definition.triggers);
        const actions = Object.entries(root.properties.definition.actions).map(([name, unknownAction]) => {
            const action = unknownAction as { type?: string; runAfter?: Record<string, unknown> };
            return {
                name,
                type: action.type,
                runAfter: action.runAfter ?? {},
            };
        });
        console.log(JSON.stringify({
            id: result.body.workflowid,
            name: result.body.name,
            etag: result.etag,
            triggers,
            actions,
        }, null, 2));
        return true;
    }
    if (command === "graph") {
        const flowId = required("FLOW_ID");
        const result = await saveFlowContext(flowId);
        console.log(`Flow graph context: ${result.dir}`);
        console.log(JSON.stringify(result.context, null, 2));
        return true;
    }
    if (command === "plan") {
        const flowId = required("FLOW_ID");
        const actionName = required("ACTION_NAME");
        const newValue = required("NEW_VALUE");
        const operation = await plan(flowId, actionName, newValue);
        console.log(JSON.stringify({
            ...operation,
            originalClientdata: "[stored locally]",
            patchedClientdata: "[stored locally]",
        }, null, 2));
        return true;
    }
    if (command === "plan-push") {
        const flowId = required("FLOW_ID");
        const irFile = required("IR_FILE");
        const proposedIR = JSON.parse(readFileSync(irFile, "utf8")) as Parameters<typeof flowPlanCommand.execute>[0]["proposedIR"];
        const result = await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", { flowId, proposedIR });
        if (!result.ok) {
            console.error(JSON.stringify(result, null, 2));
            process.exitCode = 1;
            return true;
        }
        console.log(`=== PLAN DE PUSH — ${result.data.flowName} ===`);
        console.log(result.data.summary);
        for (const entry of result.data.added) console.log(`  + AJOUT      ${entry.id} [${entry.brick}]`);
        for (const entry of result.data.removed) console.log(`  - SUPPRESSION ${entry.id} [${entry.brick}]`);
        for (const entry of result.data.changed) console.log(`  ~ MODIF      ${entry.id} [${entry.brick}]`);
        console.log(`  = inchangées : ${result.data.unchanged}`);
        return true;
    }
    if (command === "apply") {
        if (process.env.CONFIRM_WRITE !== "YES") {
            throw new Error("Set CONFIRM_WRITE=YES to apply.");
        }
        const operationId = required("OPERATION_ID");
        const operation = await applyOperation(operationId);
        console.log(JSON.stringify(operation, null, 2));
        return true;
    }
    if (command === "rollback") {
        if (process.env.CONFIRM_WRITE !== "YES") {
            throw new Error("Set CONFIRM_WRITE=YES to rollback.");
        }
        const operationId = required("OPERATION_ID");
        const operation = await rollbackOperation(operationId);
        console.log(JSON.stringify(operation, null, 2));
        return true;
    }
    if (command === "pull") {
        const result = await pullFlow(required("FLOW_ID"));
        console.log(JSON.stringify(result, null, 2));
        return true;
    }
    if (command === "push") {
        const result = await pushFlow(required("FLOW_ID"), required("IR_FILE"));
        console.log(JSON.stringify(result, null, 2));
        return true;
    }
    if (command === "push:undo") {
        const result = await undoPush(required("FLOW_ID"));
        console.log(JSON.stringify(result, null, 2));
        return true;
    }
    if (command === "verify") {
        const result = await verifyFlow(required("FLOW_ID"), required("IR_FILE"));
        console.log(JSON.stringify(result, null, 2));
        return true;
    }
    return false;
}
async function handleOperatorCommand(): Promise<boolean> {
    if (domain !== "operator") {
        return false;
    }
    if (command === "whoami") {
        // Decision D7: every execution authenticates against Azure directly.
        // The account shown is the one authenticated for THIS execution.
        const credential = resolveCredential();
        const token = await credential.getToken(`${config.baseUrl}/.default`);
        if (!token) {
            throw new Error("No Entra ID access token returned.");
        }
        const account = describeAccount(decodeAccessTokenClaims(token.token));
        console.log(JSON.stringify({
            environment: config.baseUrl,
            identifier: account.identifier,
            displayName: account.displayName,
            tenantId: account.tenantId,
            objectId: account.objectId,
            tokenExpiresOn: new Date(token.expiresOnTimestamp).toISOString(),
        }, null, 2));
        return true;
    }
    return false;
}
async function main(): Promise<void> {
    console.log(`Environment: ${config.baseUrl}`);
    /*
     * Commands are intentionally routed independently.
     *
     * Do NOT add a global:
     *
     *   if (domain !== "flow") ...
     *
     * We now have multiple Operator domains and this CLI
     * will continue growing.
     */
    if (await handleConnectorCommand())
        return;
    if (await handleWorkspaceCommand())
        return;
    if (await handleBrickCommand()) {
        return;
    }
    if (await handleIRCommand()) {
        return;
    }
    if (await handleSearchCommand()) {
        return;
    }
    if (await handleListCommand()) {
        return;
    }
    if (await handleSolutionCommand()) {
        return;
    }
    if (await handleFlowCommand()) {
        return;
    }
    if (await handleOperatorCommand()) {
        return;
    }
    printUsage();
}
main().catch((error) => {
    console.error(error instanceof Error
        ? error.message
        : error);
    process.exitCode = 1;
});