export type RegistryEntry = {
    type: number;
    kind: string;
    label: string;
    entitySet?: string;
    idField?: string;
};
const entries: RegistryEntry[] = [
    { type: 1, kind: "table", label: "Entity/Table" }, { type: 2, kind: "column", label: "Attribute/Column" }, { type: 9, kind: "optionSet", label: "Option Set" },
    { type: 24, kind: "form", label: "Form" }, { type: 26, kind: "view", label: "Saved Query/View" }, { type: 29, kind: "workflow", label: "Workflow/Process", entitySet: "workflows", idField: "workflowid" },
    { type: 60, kind: "systemForm", label: "System Form" }, { type: 61, kind: "webResource", label: "Web Resource", entitySet: "webresourceset", idField: "webresourceid" },
    { type: 62, kind: "siteMap", label: "Site Map" }, { type: 80, kind: "modelDrivenApp", label: "Model-driven App" }, { type: 91, kind: "pluginAssembly", label: "Plugin Assembly" },
    { type: 92, kind: "pluginStep", label: "SDK Message Processing Step" }, { type: 300, kind: "canvasApp", label: "Canvas App" }, { type: 371, kind: "connector", label: "Connector" },
    { type: 372, kind: "connectionReference", label: "Connection Reference" }, { type: 380, kind: "environmentVariableDefinition", label: "Environment Variable Definition" },
    { type: 381, kind: "environmentVariableValue", label: "Environment Variable Value" }
];
export const registry = new Map(entries.map(x => [x.type, x]));
export const describeType = (type: number) => registry.get(type) ?? { type, kind: "unknown", label: `Unknown (${type})` };