import { describe, expect, it } from "vitest";
import { compileIR } from "../../lib/compiler/build.js";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";
import { importFlowToIR } from "../../lib/ir/importer.js";

/**
 * C2.1 — AI Builder : aibuilderpredict_customprompt.
 * Contrat : apiId ProcessSimple/operationGroups/aibuilder,
 * connexion partagée avec Dataverse, parameters dynamiques (recordId = prompt).
 */
const YAML_AIBUILDER = `
name: "AI Builder demo"
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/run_prompt"
    brick: aibuilder.runCustomPrompt
    config:
      promptId: "00000000-0000-4000-8000-000000000001"
      parameters:
        "item/requestv2/document/base64Encoded": "@triggerBody()?['file']?['contentBytes']"
`;

const LIVE_CLIENTDATA = JSON.stringify({
    properties: {
        connectionReferences: {},
        definition: {
            triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
            actions: {
                Run_a_prompt: {
                    type: "OpenApiConnection",
                    runAfter: {},
                    inputs: {
                        parameters: {
                            recordId: "00000000-0000-4000-8000-000000000001",
                            "item/requestv2/document/base64Encoded": "@triggerBody()?['file']?['contentBytes']",
                        },
                        host: {
                            apiId: "providers/Microsoft.ProcessSimple/operationGroups/aibuilder",
                            operationId: "aibuilderpredict_customprompt",
                            connectionName: "shared_commondataserviceforapps",
                        },
                    },
                },
            },
        },
    },
    schemaVersion: "1.0.0.0",
});

describe("C2.1 — brique AI Builder (runCustomPrompt)", () => {
    it("compile selon le contrat AI Builder", () => {
        const ir = parseFlowYaml(YAML_AIBUILDER);
        const compiled = compileIR(ir);
        const action = compiled.clientDataObject.properties.definition.actions["run_prompt"] as {
            type: string;
            inputs: { host: Record<string, string>; parameters: Record<string, unknown> };
        };
        expect(action.type).toBe("OpenApiConnection");
        expect(action.inputs.host.apiId).toBe("providers/Microsoft.ProcessSimple/operationGroups/aibuilder");
        expect(action.inputs.host.operationId).toBe("aibuilderpredict_customprompt");
        expect(action.inputs.host.connectionName).toBe("shared_commondataserviceforapps");
        expect(action.inputs.parameters.recordId).toBe("00000000-0000-4000-8000-000000000001");
        expect(action.inputs.parameters["item/requestv2/document/base64Encoded"]).toContain("contentBytes");
    });

    it("l'importer reconnaît une action AI Builder en brique native (pas opaque)", () => {
        const ir = importFlowToIR("flow-1", "Example flow", LIVE_CLIENTDATA);
        const prompt = ir.nodes.find((n) => n.id.includes("Run_a_prompt") || n.id.includes("run_prompt"));
        expect(prompt?.brick).toBe("aibuilder.runCustomPrompt");
        expect(prompt?.support).toBe("native");
    });

    it("le round-trip reste équivalent", () => {
        const ir = parseFlowYaml(YAML_AIBUILDER);
        const report = roundtripIR(ir);
        expect(report.equivalent).toBe(true);
    });
});
