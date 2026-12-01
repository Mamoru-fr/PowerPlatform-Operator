import { describe, expect, it } from "vitest";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import { compileIR } from "../../lib/compiler/build.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";

/**
 * Gate : l'authoring de flows avec VRAIS connecteurs doit produire un
 * clientData que Power Automate accepte (prouvé live le 2026-12-01, flow
 * f5ed8428-72ed-f111-84e9-70a8a57d19b0) — host + connectionReferences +
 * parameters, depuis un IR haut niveau (config.table/fields, pas de host à écrire).
 */
const YAML_DATAVERSE_AND_SHAREPOINT = `
name: Operator - Authoring Connecteurs
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/create_row"
    brick: dataverse.createRow
    config:
      table: "accounts"
      fields:
        name: "Démo Power Operator"
  - id: "actions/share_link"
    brick: sharepoint.CreateSharingLink
    config:
      parameters:
        dataset: "https://agl.example.sharepoint.com/sites/odyssee"
        id: "file-guid-1"
        table: "Documents"
        permission/scope: "Anonymous"
        permission/type: "View"
      host:
        apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline"
        operationId: "CreateSharingLink"
        connectionName: "shared_sharepointonline"
`;

describe("authoring avec vrais connecteurs — le chemin vers les flows utiles", () => {
    it("compile un IR dataverse haut niveau en action OpenApiConnection complète", () => {
        const ir = parseFlowYaml(YAML_DATAVERSE_AND_SHAREPOINT);
        const validation = validateCompilableIR(ir);
        expect(validation.valid).toBe(true);
        const compiled = compileIR(ir);
        const props = compiled.clientDataObject.properties;
        // connectionReferences dérivées des connecteurs utilisés
        const referenceNames = Object.keys(props.connectionReferences);
        expect(referenceNames).toContain("shared_commondataserviceforapps");
        expect(referenceNames).toContain("shared_sharepointonline");
        expect(referenceNames).toHaveLength(2);
        const createRow = props.definition.actions["create_row"] as {
            type: string;
            inputs: { host: Record<string, string>; parameters: Record<string, unknown> };
        };
        expect(createRow.type).toBe("OpenApiConnection");
        expect(createRow.inputs.host.operationId).toBe("CreateRecord");
        expect(createRow.inputs.host.connectionReferenceName).toBe("shared_commondataserviceforapps");
        expect(createRow.inputs.parameters.entityName).toBe("accounts");
        expect(createRow.inputs.parameters["item/name"]).toBe("Démo Power Operator");
    });

    it("préserve un host authoring explicite (brick sharepoint avec host fourni)", () => {
        const ir = parseFlowYaml(YAML_DATAVERSE_AND_SHAREPOINT);
        const compiled = compileIR(ir);
        const shareLink = compiled.clientDataObject.properties.definition.actions["share_link"] as {
            inputs: { host: Record<string, string>; parameters: Record<string, unknown> };
        };
        expect(shareLink.inputs.host.connectionName).toBe("shared_sharepointonline");
        expect(shareLink.inputs.host.operationId).toBe("CreateSharingLink");
        expect(shareLink.inputs.parameters.dataset).toBe("https://agl.example.sharepoint.com/sites/odyssee");
    });

    it("reste équivalent au round-trip (le sésame du push)", () => {
        const ir = parseFlowYaml(YAML_DATAVERSE_AND_SHAREPOINT);
        const report = roundtripIR(ir);
        expect(report.equivalent).toBe(true);
    });
});
