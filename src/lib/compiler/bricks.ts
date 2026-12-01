import {
    compileDataverseAction,
    compileDataverseTrigger,
    DEFAULT_DATAVERSE_REFERENCE,
} from "../bricks/dataverse/compiler.js";
import type { IRNode } from "../ir/model.js";
import type { PowerAutomateAction } from "../power-automate/model.js";
import type { CompilerOptions } from "./options.js";
import { compileNativeOpenApi, NATIVE_OPENAPI_BRICKS } from "../bricks/microsoft/compiler.js";
import { requireRecordField, requireStringField } from "../core/fields.js";

interface BrickCompiler {
    readonly brick: string;
    compile(
        node: IRNode,
        options: CompilerOptions,
    ): PowerAutomateAction;
}

interface ManualTriggerSchema {
    type?: unknown;
    properties?: unknown;
    required?: unknown;
    [key: string]: unknown;
}

interface ManualTriggerInputs {
    schema?: ManualTriggerSchema;
    [key: string]: unknown;
}

function value(node: IRNode, key: string): unknown {
    return node.config[key];
}

function createCompiler(
    brick: string,
    compile: (
        node: IRNode,
        options: CompilerOptions,
    ) => PowerAutomateAction,
): BrickCompiler {
    return {
        brick,
        compile,
    };
}

function dataverseContext(options: CompilerOptions) {
    return {
        connectionReferenceName:
            options.dataverseConnectionReferenceName ??
            DEFAULT_DATAVERSE_REFERENCE,
        hostTemplate: options.dataverseHostTemplate,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compileManualTriggerInputs(node: IRNode): ManualTriggerInputs {
    const configuredInputs = node.config.inputs;
    const inputs: ManualTriggerInputs = isRecord(configuredInputs)
        ? structuredClone(configuredInputs) as ManualTriggerInputs
        : {
            schema: {
                type: "object",
                properties: {},
            },
        };
    const schema = isRecord(inputs.schema)
        ? inputs.schema as ManualTriggerSchema
        : {
            type: "object",
            properties: {},
        };

    if (!Array.isArray(schema.required)) {
        schema.required = [];
    }

    inputs.schema = schema;
    return inputs;
}

const compilers: BrickCompiler[] = [
    createCompiler("core.compose", (node) => ({
        type: "Compose",
        inputs: value(node, "value"),
    })),
    createCompiler("core.parseJson", (node) => ({
        type: "ParseJson",
        inputs: {
            content: value(node, "content"),
            schema: value(node, "schema"),
        },
    })),
    createCompiler("core.initializeVariable", (node) => ({
        type: "InitializeVariable",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.setVariable", (node) => ({
        type: "SetVariable",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.incrementVariable", (node) => ({
        type: "IncrementVariable",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.appendString", (node) => ({
        type: "AppendToStringVariable",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.appendArray", (node) => ({
        type: "AppendToArrayVariable",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.select", (node) => ({
        type: "Select",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.filterArray", (node) => ({
        type: "Query",
        inputs: value(node, "inputs"),
    })),
    createCompiler("core.response", (node) => ({
        type: "Response",
        inputs: {
            statusCode: value(node, "statusCode"),
            body: value(node, "body"),
            headers: value(node, "headers"),
            schema: value(node, "schema"),
        },
    })),
    createCompiler("powerautomate.childFlow", (node) => ({
        type: "Workflow",
        inputs: {
            host: { workflowReferenceName: value(node, "workflowId") },
            body: value(node, "inputs") ?? {},
        },
    })),
    createCompiler("control.terminate", (node) => ({
        type: "Terminate",
        inputs: value(node, "inputs"),
    })),
    createCompiler("aibuilder.runCustomPrompt", (node) => {
        // Contrat réel Odyssée (OCRDocument) : prompt custom = recordId dans
        // les parameters, entrées dynamiques (item/...), connexion Dataverse.
        const config = node.config as Record<string, unknown>;
        const parameters = requireRecordField(config.parameters, "parameters", node.id, "AI Builder node");
        const promptId = requireStringField(config.promptId, "promptId", node.id, "AI Builder node");
        return {
            type: "OpenApiConnection",
            inputs: {
                host: {
                    apiId: "providers/Microsoft.ProcessSimple/operationGroups/aibuilder",
                    operationId: "aibuilderpredict_customprompt",
                    connectionName: "shared_commondataserviceforapps",
                },
                parameters: { recordId: promptId, ...parameters },
            },
        };
    }),
    ...[
        "dataverse.getRow",
        "dataverse.listRows",
        "dataverse.createRow",
        "dataverse.updateRow",
    ].map((brick) => createCompiler(
        brick,
        (node, options) => compileDataverseAction(
            node,
            dataverseContext(options),
        ),
    )),
    ...[...NATIVE_OPENAPI_BRICKS.keys()]
        .filter((brick) => brick !== "sharepoint.GetOnNewFileItems")
        .map((brick) => createCompiler(brick, (node) => compileNativeOpenApi(node))),
];

const compilerByBrick = new Map(
    compilers.map((compiler) => [compiler.brick, compiler]),
);

export function compileTrigger(
    node: IRNode,
    options: CompilerOptions,
): PowerAutomateAction {
    if (node.brick === "core.manualTrigger") {
        return {
            type: "Request",
            kind: "Button",
            inputs: compileManualTriggerInputs(node),
        };
    }

    if (node.brick === "core.recurrenceTrigger") {
        return {
            type: "Recurrence",
            recurrence: value(node, "recurrence"),
        };
    }

    if (node.brick === "sharepoint.GetOnNewFileItems") {
        return compileNativeOpenApi(node);
    }
    if (node.brick === "dataverse.rowChangedTrigger" || node.brick === "dataverse.businessEventTrigger") {
        return compileDataverseTrigger(
            node,
            dataverseContext(options),
        );
    }

    throw new Error(`Unsupported trigger brick '${node.brick}'.`);
}

export function compileAction(
    node: IRNode,
    options: CompilerOptions,
): PowerAutomateAction {
    const compiler = compilerByBrick.get(node.brick);

    if (!compiler) {
        throw new Error(`Unsupported action brick '${node.brick}'.`);
    }

    return compiler.compile(node, options);
}