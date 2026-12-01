import { describe, expect, it } from "vitest";
import { compileIR } from "../../lib/compiler/build.js";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";
import { importConnectorConfig } from "../../lib/bricks/config.js";
import { importFlowToIR } from "../../lib/ir/importer.js";
import type { OperatorIR } from "../../lib/ir/model.js";

/**
 * Le dernier trigger manquant d'Odyssée (cartographie 2026-12-01 des 46
 * flows) : BusinessEventsTrigger — et il porte sur le flow de test
 * A96BA763 (agl_SendToValidation sur agl_demande). Contrat relevé sur le
 * package de solution réel.
 */

const BUSINESS_EVENT_IR: OperatorIR = {
    version: 1,
    kind: "workflow",
    metadata: { sourceId: "test-business-event", name: "Business Event flow" },
    nodes: [
        {
            id: "trigger:businessevent",
            brick: "dataverse.businessEventTrigger",
            label: "When a business event is run",
            support: "native",
            risk: "MEDIUM",
            config: {
                table: "agl_demande",
                sdkMessage: "agl_SendToValidation",
                catalog: "allcatalog",
                category: "allcategory",
            },
        },
        { id: "actions/ack", brick: "core.compose", label: "Ack", support: "native", risk: "LOW", config: { value: "received" } },
    ],
    edges: [{ from: "trigger:businessevent", to: "actions/ack", kind: "control", statuses: ["Fired"] }],
    warnings: [],
    risk: "MEDIUM",
};

const LIVE_BUSINESS_EVENT_CLIENTDATA = JSON.stringify({
    properties: {
        connectionReferences: {
            shared_commondataserviceforapps: {
                runtimeSource: "embedded",
                connection: { connectionReferenceLogicalName: "agl_sharedcommondataserviceforapps_cdf1f" },
                api: { name: "shared_commondataserviceforapps" },
            },
        },
        definition: {
            $schema: "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
            contentVersion: "1.0.0.0",
            parameters: { $authentication: { defaultValue: {}, type: "SecureObject" }, $connections: { defaultValue: {}, type: "Object" } },
            triggers: {
                "When_a_business_event_is_run": {
                    type: "OpenApiConnectionWebhook",
                    inputs: {
                        parameters: {
                            catalog: "allcatalog",
                            category: "allcategory",
                            "subscriptionRequest/entityname": "agl_demande",
                            "subscriptionRequest/sdkmessagename": "agl_SendToValidation",
                        },
                        host: {
                            apiId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps",
                            operationId: "BusinessEventsTrigger",
                            connectionName: "shared_commondataserviceforapps",
                        },
                    },
                },
            },
            actions: {
                Ack: { type: "Compose", inputs: "received", runAfter: {} },
            },
            outputs: {},
        },
    },
    schemaVersion: "1.0.0.0",
});

describe("trigger Business Event (dataverse.businessEventTrigger) — le 22e pattern", () => {
    it("compile en OpenApiConnectionWebhook avec le contrat du package réel", () => {
        const compiled = compileIR(BUSINESS_EVENT_IR);
        const trigger = compiled.clientDataObject.properties.definition.triggers["businessevent"] as {
            type: string;
            inputs: { host: { operationId: string }; parameters: Record<string, unknown> };
        };
        expect(trigger.type).toBe("OpenApiConnectionWebhook");
        expect(trigger.inputs.host.operationId).toBe("BusinessEventsTrigger");
        expect(trigger.inputs.parameters["subscriptionRequest/entityname"]).toBe("agl_demande");
        expect(trigger.inputs.parameters["subscriptionRequest/sdkmessagename"]).toBe("agl_SendToValidation");
        expect(trigger.inputs.parameters.catalog).toBe("allcatalog");
        expect(trigger.inputs.parameters.category).toBe("allcategory");
    });

    it("est authoring-able en YAML et validé par le compilateur", () => {
        const ir = parseFlowYaml(`
trigger:
  id: "trigger:businessevent"
  brick: dataverse.businessEventTrigger
  config:
    table: "agl_demande"
    sdkMessage: "agl_SendToValidation"
actions:
  - id: "actions/ack"
    brick: core.compose
    config: { value: "received" }
`);
        const validation = validateCompilableIR(ir);
        expect(validation.valid).toBe(true);
        const report = roundtripIR(ir);
        expect(report.equivalent).toBe(true);
    });

    it("l'importer désambiguïse les webhooks Dataverse par operationId (pas de confusion rowChanged/businessEvent)", () => {
        const ir = importFlowToIR("flow-1", "Business Event flow", LIVE_BUSINESS_EVENT_CLIENTDATA);
        const trigger = ir.nodes.find((n) => n.id.startsWith("trigger"));
        expect(trigger?.brick).toBe("dataverse.businessEventTrigger");
        expect(trigger?.config.table).toBe("agl_demande");
        expect(trigger?.config.sdkMessage).toBe("agl_SendToValidation");
    });

    it("importConnectorConfig lit le contrat BusinessEventsTrigger", () => {
        const config = importConnectorConfig("BusinessEventsTrigger", {
            catalog: "allcatalog",
            category: "allcategory",
            "subscriptionRequest/entityname": "agl_demande",
            "subscriptionRequest/sdkmessagename": "agl_SendToValidation",
        });
        expect(config).toEqual({
            table: "agl_demande",
            sdkMessage: "agl_SendToValidation",
            catalog: "allcatalog",
            category: "allcategory",
        });
    });
});
