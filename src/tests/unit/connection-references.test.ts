import { describe, expect, it } from "vitest";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import { compileIR } from "../../lib/compiler/build.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";
import { importFlowToIR } from "../../lib/ir/importer.js";

/**
 * C1 — Connection references (leçon Alexis : les flows créés arrivaient
 * sans connexion branchée). L'authoring déclare « connections: » (nom de
 * référence API -> référence de connexion de solution), le compilateur
 * émet la forme solution, l'importer lit les
 * références existantes, et flow.create refuse tout connecteur sans
 * connexion en listant ce que l'environnement propose.
 */

const YAML_WITH_CONNECTIONS = `
name: "123456 - Connexion branchée"
connections:
  shared_commondataserviceforapps: demo_sharedcommondataserviceforapps_12345
  shared_sharepointonline: demo_sharedsharepointonline_12345
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/create_row"
    brick: dataverse.createRow
    config:
      table: "demo_demande"
      fields:
        demo_name: "test"
  - id: "actions/share_link"
    brick: sharepoint.CreateSharingLink
    config:
      parameters:
        dataset: "https://example.sharepoint.com/sites/example"
        id: "file-guid-1"
        table: "Documents"
        permission/scope: "Anonymous"
        permission/type: "View"
      host:
        apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline"
        operationId: "CreateSharingLink"
        connectionName: "shared_sharepointonline"
`;

describe("C1 — connection references (authoring -> compile -> import)", () => {
    it("le YAML authoring porte la section connections dans l'IR", () => {
        const ir = parseFlowYaml(YAML_WITH_CONNECTIONS);
        expect(ir.connections).toEqual({
            shared_commondataserviceforapps: "demo_sharedcommondataserviceforapps_12345",
            shared_sharepointonline: "demo_sharedsharepointonline_12345",
        });
    });

    it("le compilateur émet la forme solution (référence logique)", () => {
        const ir = parseFlowYaml(YAML_WITH_CONNECTIONS);
        const compiled = compileIR(ir);
        const cr = compiled.clientDataObject.properties.connectionReferences as Record<string, unknown>;
        const dvRef = cr.shared_commondataserviceforapps as Record<string, unknown>;
        expect(dvRef.runtimeSource).toBe("embedded");
        expect(dvRef.connection).toEqual({ connectionReferenceLogicalName: "demo_sharedcommondataserviceforapps_12345" });
        expect(dvRef.api).toEqual({ name: "shared_commondataserviceforapps" });
        const spRef = cr.shared_sharepointonline as Record<string, unknown>;
        expect(spRef.connection).toEqual({ connectionReferenceLogicalName: "demo_sharedsharepointonline_12345" });
    });

    it("sans connections: le comportement Invoker est inchangé (rétro-compatibilité)", () => {
        const ir = parseFlowYaml(`
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/a"
    brick: dataverse.createRow
    config: { table: "accounts", fields: { name: "x" } }
`);
        const compiled = compileIR(ir);
        const cr = compiled.clientDataObject.properties.connectionReferences as Record<string, { source?: string }>;
        expect(cr.shared_commondataserviceforapps?.source).toBe("Invoker");
    });

    it("l'importer lit les connectionReferences existantes du flow live (ir.connections)", () => {
        const clientdata = JSON.stringify({
            properties: {
                connectionReferences: {
                    shared_commondataserviceforapps: {
                        runtimeSource: "embedded",
                        connection: { connectionReferenceLogicalName: "demo_sharedcommondataserviceforapps_12345" },
                        api: { name: "shared_commondataserviceforapps" },
                    },
                },
                definition: {
                    triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                    actions: { A: { type: "Compose", inputs: "x", runAfter: {} } },
                },
            },
            schemaVersion: "1.0.0.0",
        });
        const ir = importFlowToIR("flow-1", "Live flow", clientdata);
        expect(ir.connections).toEqual({ shared_commondataserviceforapps: "demo_sharedcommondataserviceforapps_12345" });
    });

    it("le round-trip reste équivalent avec connections déclarées", () => {
        const ir = parseFlowYaml(YAML_WITH_CONNECTIONS);
        const validation = validateCompilableIR(ir);
        expect(validation.valid).toBe(true);
        const report = roundtripIR(ir);
        expect(report.equivalent).toBe(true);
        expect(report.reimported.connections).toEqual(ir.connections);
    });
});
