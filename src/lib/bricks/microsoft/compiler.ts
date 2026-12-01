import type { IRNode } from "../../ir/model.js";
import type { PowerAutomateAction, PowerAutomateHost } from "../../power-automate/model.js";

const OPERATION_HOSTS: Record<string, { apiId: string; connectionName: string }> = {
    Manager_V2: { apiId: "/providers/Microsoft.PowerApps/apis/shared_office365users", connectionName: "shared_office365users" },
    SearchUserV2: { apiId: "/providers/Microsoft.PowerApps/apis/shared_office365users", connectionName: "shared_office365users" },
    CreateFile: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    CreateNewFolder: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    CreateSharingLink: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    GetFileContent: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    GetFileItems: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    GetOnNewFileItems: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    PatchFileItem: { apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline", connectionName: "shared_sharepointonline" },
    PostCardToConversation: { apiId: "/providers/Microsoft.PowerApps/apis/shared_teams", connectionName: "shared_teams" },
};

export const NATIVE_OPENAPI_BRICKS = new Map<string, string>([
    ["outlook.Manager_V2", "Manager_V2"],
    ["outlook.SearchUserV2", "SearchUserV2"],
    ["sharepoint.CreateFile", "CreateFile"],
    ["sharepoint.CreateNewFolder", "CreateNewFolder"],
    ["sharepoint.CreateSharingLink", "CreateSharingLink"],
    ["sharepoint.GetFileContent", "GetFileContent"],
    ["sharepoint.GetFileItems", "GetFileItems"],
    ["sharepoint.GetOnNewFileItems", "GetOnNewFileItems"],
    ["sharepoint.PatchFileItem", "PatchFileItem"],
    ["teams.PostCardToConversation", "PostCardToConversation"],
]);

const REQUIRED_PARAMETERS: Record<string, string[]> = {
    Manager_V2: ["id"],
    SearchUserV2: ["isSearchTermRequired", "searchTerm"],
    CreateFile: ["dataset", "folderPath", "name", "body"],
    CreateNewFolder: ["dataset", "table", "parameters/path"],
    CreateSharingLink: ["dataset", "table", "id", "permission/type", "permission/scope"],
    GetFileContent: ["dataset", "id", "inferContentType"],
    GetFileItems: ["dataset", "table", "folderPath", "viewScopeOption"],
    GetOnNewFileItems: ["dataset", "table"],
    PatchFileItem: ["dataset", "table", "id", "item/Document_x0020_Name"],
    PostCardToConversation: ["poster", "location", "body/recipient", "body/messageBody"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function operationFor(node: IRNode): string {
    const operation = NATIVE_OPENAPI_BRICKS.get(node.brick);
    if (!operation) {
        throw new Error(`Unsupported native OpenAPI brick '${node.brick}'.`);
    }
    return operation;
}
function parametersFor(node: IRNode): Record<string, unknown> {
    if (!isRecord(node.config.parameters)) {
        throw new Error(`OpenAPI node '${node.id}' requires object config.parameters.`);
    }
    return node.config.parameters;
}
function hostFor(node: IRNode, operationId: string): PowerAutomateHost {
    const donor = OPERATION_HOSTS[operationId];
    const configured = isRecord(node.config.host) ? node.config.host : {};
    return {
        apiId: typeof configured.apiId === "string" ? configured.apiId : donor.apiId,
        operationId,
        ...(typeof configured.connectionReferenceName === "string"
            ? { connectionReferenceName: configured.connectionReferenceName }
            : { connectionName: typeof configured.connectionName === "string" ? configured.connectionName : donor.connectionName }),
    };
}
export function validateNativeOpenApiNode(node: IRNode): string[] {
    const operation = operationFor(node);
    const parameters = isRecord(node.config.parameters) ? node.config.parameters : {};
    const missing = REQUIRED_PARAMETERS[operation].filter((key) => parameters[key] === undefined || parameters[key] === null || parameters[key] === "");
    if (!isRecord(node.config.parameters)) {
        return ["OPENAPI_PARAMETERS_MISSING", ...missing.map(() => "OPENAPI_REQUIRED_PARAMETER_MISSING")];
    }
    return missing.map(() => "OPENAPI_REQUIRED_PARAMETER_MISSING");
}
function optionalProperties(node: IRNode): Record<string, unknown> {
    const output: Record<string, unknown> = {};
    for (const key of ["runtimeConfiguration", "recurrence", "splitOn"] as const) {
        if (node.config[key] !== undefined) {
            output[key] = structuredClone(node.config[key]);
        }
    }
    return output;
}
export function compileNativeOpenApi(node: IRNode): PowerAutomateAction {
    const operationId = operationFor(node);
    return {
        type: "OpenApiConnection",
        inputs: {
            parameters: structuredClone(parametersFor(node)),
            host: hostFor(node, operationId),
        },
        ...optionalProperties(node),
    };
}