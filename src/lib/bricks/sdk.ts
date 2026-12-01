import type { Risk, } from "../ir/model.js";
export type BrickManifest = {
    id: string;
    label: string;
    category: string;
    risk: Risk;
    powerAutomateTypes: string[];
    support: "native" | "recognized";
};
function native(id: string, label: string, category: string, risk: Risk, powerAutomateTypes: string[]): BrickManifest {
    return {
        id,
        label,
        category,
        risk,
        powerAutomateTypes,
        support: "native",
    };
}
export const bricks: BrickManifest[] = [
    native("core.manualTrigger", "Manual Trigger", "Triggers", "LOW", ["Request"]),
    native("core.recurrenceTrigger", "Recurrence", "Triggers", "LOW", ["Recurrence"]),
    native("core.compose", "Compose", "Data", "LOW", ["Compose"]),
    native("core.parseJson", "Parse JSON", "Data", "LOW", ["ParseJson"]),
    native("core.initializeVariable", "Initialize Variable", "Variables", "LOW", ["InitializeVariable"]),
    native("core.setVariable", "Set Variable", "Variables", "LOW", ["SetVariable"]),
    native("core.appendString", "Append String Variable", "Variables", "LOW", ["AppendToStringVariable"]),
    native("core.incrementVariable", "Increment Variable", "Variables", "LOW", ["IncrementVariable"]),
    native("core.appendArray", "Append Array Variable", "Variables", "LOW", ["AppendToArrayVariable"]),
    native("core.select", "Select", "Data", "LOW", ["Select"]),
    native("core.filterArray", "Filter Array", "Data", "LOW", ["Query"]),
    native("control.condition", "Condition", "Control", "MEDIUM", ["If"]),
    native("control.switch", "Switch", "Control", "MEDIUM", ["Switch"]),
    native("control.foreach", "Apply to each", "Control", "MEDIUM", ["Foreach"]),
    native("control.until", "Do until", "Control", "HIGH", ["Until"]),
    native("control.scope", "Scope", "Control", "LOW", ["Scope"]),
    native("control.terminate", "Terminate", "Control", "MEDIUM", ["Terminate"]),
    native("core.response", "Respond to a Power Apps or agent", "HTTP", "MEDIUM", ["Response"]),
    native("powerautomate.childFlow", "Child Flow", "Power Automate", "MEDIUM", ["Workflow"]),
    native("sharepoint.GetOnNewFileItems", "When a file is created", "SharePoint", "LOW", ["OpenApiConnection"]),
    native("sharepoint.GetFileItems", "Get files", "SharePoint", "LOW", ["OpenApiConnection"]),
    native("sharepoint.GetFileContent", "Get file content", "SharePoint", "LOW", ["OpenApiConnection"]),
    native("sharepoint.CreateFile", "Create file", "SharePoint", "HIGH", ["OpenApiConnection"]),
    native("sharepoint.CreateNewFolder", "Create folder", "SharePoint", "HIGH", ["OpenApiConnection"]),
    native("sharepoint.CreateSharingLink", "Create sharing link", "SharePoint", "HIGH", ["OpenApiConnection"]),
    native("sharepoint.PatchFileItem", "Update file properties", "SharePoint", "HIGH", ["OpenApiConnection"]),
    native("outlook.Manager_V2", "Get manager", "Office 365 Users", "LOW", ["OpenApiConnection"]),
    native("outlook.SearchUserV2", "Search users", "Office 365 Users", "LOW", ["OpenApiConnection"]),
    native("teams.PostCardToConversation", "Post card to conversation", "Teams", "MEDIUM", ["OpenApiConnection"]),
    native("aibuilder.runCustomPrompt", "Run a prompt (AI Builder)", "AI Builder", "MEDIUM", ["OpenApiConnection"]),
    native("dataverse.rowChangedTrigger", "When a row is added/modified", "Dataverse", "MEDIUM", ["OpenApiConnectionWebhook"]),
    native("dataverse.businessEventTrigger", "When a business event is run", "Dataverse", "MEDIUM", ["OpenApiConnectionWebhook"]),
    native("dataverse.getRow", "Get row by ID", "Dataverse", "LOW", ["OpenApiConnection"]),
    native("dataverse.listRows", "List rows", "Dataverse", "LOW", ["OpenApiConnection"]),
    native("dataverse.createRow", "Add a row", "Dataverse", "HIGH", ["OpenApiConnection"]),
    native("dataverse.updateRow", "Update a row", "Dataverse", "HIGH", ["OpenApiConnection"]),
    {
        id: "microsoft.openApiConnection",
        label: "Microsoft Connector Action",
        category: "Connectors",
        risk: "MEDIUM",
        powerAutomateTypes: [
            "OpenApiConnection",
            "OpenApiConnectionWebhook",
        ],
        support: "recognized",
    },
    {
        id: "core.expressionLegacy",
        label: "Legacy Expression",
        category: "Legacy",
        risk: "MEDIUM",
        powerAutomateTypes: ["Expression"],
        support: "recognized",
    },
];
export function findBrick(powerAutomateType: string) {
    return bricks.find((brick) => brick.powerAutomateTypes.includes(powerAutomateType));
}