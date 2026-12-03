import { describe, expect, it } from "vitest";
import { preserveLiveConnectionReferences } from "../../lib/flows/code-first.js";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { compileIR } from "../../lib/compiler/build.js";
import type { OperatorIR } from "../../lib/ir/model.js";

function dataverseIr(connections?: Record<string, string>): OperatorIR {
    const ir = parseFlowYaml(`
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/a"
    brick: dataverse.createRow
    config: { table: "accounts", fields: { name: "x" } }
`);
    ir.connections = connections;
    return ir;
}

describe("C1 — le push préserve les connexions du flow live", () => {
    const liveClientdata = JSON.stringify({
        properties: {
            connectionReferences: {
                shared_commondataserviceforapps: {
                    runtimeSource: "embedded",
                    connection: { connectionReferenceLogicalName: "demo_sharedcommondataserviceforapps_12345" },
                    api: { name: "shared_commondataserviceforapps" },
                },
            },
            definition: { triggers: {}, actions: {} },
        },
        schemaVersion: "1.0.0.0",
    });

    it("IR sans connexions : les refs du flow live sont réutilisées (pas de débranchement)", () => {
        const compiled = compileIR(dataverseIr());
        const preserved = preserveLiveConnectionReferences(compiled, liveClientdata, undefined);
        const refs = preserved.clientDataObject.properties.connectionReferences as Record<string, { connection?: { connectionReferenceLogicalName?: string } }>;
        expect(refs.shared_commondataserviceforapps?.connection?.connectionReferenceLogicalName).toBe("demo_sharedcommondataserviceforapps_12345");
        expect(JSON.parse(preserved.clientdata)).toEqual(preserved.clientDataObject);
    });

    it("IR avec connexions déclarées : elles gagnent (l'auteur a tranché)", () => {
        const compiled = compileIR(dataverseIr({ shared_commondataserviceforapps: "demo_autre_reference" }));
        const preserved = preserveLiveConnectionReferences(compiled, liveClientdata, { shared_commondataserviceforapps: "demo_autre_reference" });
        const refs = preserved.clientDataObject.properties.connectionReferences as Record<string, { connection?: { connectionReferenceLogicalName?: string } }>;
        expect(refs.shared_commondataserviceforapps?.connection?.connectionReferenceLogicalName).toBe("demo_autre_reference");
    });

    it("flow live sans refs (composes seuls) : comportement inchangé", () => {
        const compiled = compileIR(dataverseIr());
        const emptyLive = JSON.stringify({ properties: { connectionReferences: {}, definition: {} }, schemaVersion: "1.0.0.0" });
        const preserved = preserveLiveConnectionReferences(compiled, emptyLive, undefined);
        expect(preserved.clientdata).toBe(compiled.clientdata);
    });

    it("clientdata live illisible : comportement inchangé (pas de crash)", () => {
        const compiled = compileIR(dataverseIr());
        const preserved = preserveLiveConnectionReferences(compiled, "pas du json", undefined);
        expect(preserved.clientdata).toBe(compiled.clientdata);
    });
});
