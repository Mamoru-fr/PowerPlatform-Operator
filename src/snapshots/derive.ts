import { OperatorError } from "../core/errors.js";

export type SnapshotDerivationPreset =
    | "manual-required"
    | "template-name"
    | "remove-connections"
    | "legacy-normalization";

interface ClientdataRoot {
    properties?: {
        templateName?: string;
        definition?: {
            parameters?: Record<string, unknown>;
            triggers?: Record<string, unknown>;
        };
    };
}

function requireObject(
    value: unknown,
    path: string,
): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new OperatorError(
            "SNAPSHOT_DERIVE_PATH_MISSING",
            `Expected object at '${path}'.`,
        );
    }

    return value as Record<string, unknown>;
}

function addManualRequired(root: ClientdataRoot): void {
    const properties = requireObject(root.properties, "properties");
    const definition = requireObject(properties.definition, "properties.definition");
    const triggers = requireObject(definition.triggers, "properties.definition.triggers");
    const manual = requireObject(triggers.manual, "properties.definition.triggers.manual");
    const inputs = requireObject(manual.inputs, "properties.definition.triggers.manual.inputs");
    const schema = requireObject(inputs.schema, "properties.definition.triggers.manual.inputs.schema");

    schema.required = [];
}

function addTemplateName(root: ClientdataRoot): void {
    const properties = requireObject(root.properties, "properties");
    properties.templateName = "";
}

function removeConnections(root: ClientdataRoot): void {
    const properties = requireObject(root.properties, "properties");
    const definition = requireObject(properties.definition, "properties.definition");
    const parameters = requireObject(
        definition.parameters,
        "properties.definition.parameters",
    );

    delete parameters.$connections;
}

export function deriveClientdata(
    clientdata: string,
    preset: SnapshotDerivationPreset,
): string {
    const root = JSON.parse(clientdata) as ClientdataRoot;

    if (preset === "manual-required") {
        addManualRequired(root);
    }
    else if (preset === "template-name") {
        addTemplateName(root);
    }
    else if (preset === "remove-connections") {
        removeConnections(root);
    }
    else if (preset === "legacy-normalization") {
        addManualRequired(root);
        addTemplateName(root);
        removeConnections(root);
    }
    else {
        throw new OperatorError(
            "SNAPSHOT_DERIVE_PRESET_UNSUPPORTED",
            `Unsupported snapshot derivation preset '${preset}'.`,
        );
    }

    return JSON.stringify(root);
}