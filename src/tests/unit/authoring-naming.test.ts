import { describe, expect, it } from "vitest";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";

/**
 * Règle de nommage Alexis (2026-12-01) :
 * - Flow sans nom : « [code solution] - [rôle] » (ex : 123456 - Process Orders)
 * - Connecteur sans label : « [Nom de la brique] - [rôle] »
 *   (ex : Update Row - Update Order)
 */
const YAML_FLOW_NAMED_BY_ROLE = `
solutionCode: "123456"
role: "Process Orders"
trigger:
  id: "trigger:manual"
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/list_orders"
    brick: dataverse.listRows
    role: "Fetch orders"
    config:
      table: "demo_orders"
  - id: "actions/update_row"
    brick: dataverse.updateRow
    role: "Update Order"
    config:
      table: "demo_order"
      rowId: "row-guid-1"
      fields:
        demo_status: "Validated"
`;

describe("règle de nommage — flow et connecteurs", () => {
    it("nomme le flow « [code solution] - [rôle] » quand aucun nom n'est donné", () => {
        const ir = parseFlowYaml(YAML_FLOW_NAMED_BY_ROLE);
        expect(ir.metadata.name).toBe("123456 - Process Orders");
    });

    it("préserve un nom explicite (la règle ne s'applique qu'en absence)", () => {
        const ir = parseFlowYaml(`
name: "Mon nom à moi"
solutionCode: "123456"
role: "Ignoré pour le nom"
trigger:
  brick: core.manualTrigger
  config: {}
`);
        expect(ir.metadata.name).toBe("Mon nom à moi");
    });

    it("labellise un connecteur « [Nom de la brique] - [rôle] »", () => {
        const ir = parseFlowYaml(YAML_FLOW_NAMED_BY_ROLE);
        const listRows = ir.nodes.find((n) => n.id === "actions/list_orders");
        const updateRow = ir.nodes.find((n) => n.id === "actions/update_row");
        expect(listRows?.label).toBe("List rows - Fetch orders");
        expect(updateRow?.label).toBe("Update a row - Update Order");
    });

    it("labellise depuis l'id quand aucun rôle n'est donné (comportement inchangé)", () => {
        const ir = parseFlowYaml(`
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/plain"
    brick: core.compose
    config: { value: "x" }
`);
        expect(ir.nodes.find((n) => n.id === "actions/plain")?.label).toBe("actions/plain");
    });

    it("préserve un label explicite sur l'action", () => {
        const ir = parseFlowYaml(`
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: "actions/titled"
    brick: core.compose
    label: "Mon libellé"
    role: "Ignoré pour le label"
    config: { value: "x" }
`);
        expect(ir.nodes.find((n) => n.id === "actions/titled")?.label).toBe("Mon libellé");
    });

    it("flow sans nom ni rôle : fallback lisible « Operator - Nouveau flow »", () => {
        const ir = parseFlowYaml(`
trigger:
  brick: core.manualTrigger
  config: {}
`);
        expect(ir.metadata.name).toBe("Operator - Nouveau flow");
    });
});
