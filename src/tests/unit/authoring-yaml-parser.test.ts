import { describe, expect, it } from "vitest";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { validateIR } from "../../lib/ir/validator.js";

const SIMPLE = `
name: Relancer les demandes en attente
trigger:
  brick: core.recurrenceTrigger
  config:
    frequency: Day
    interval: 1
actions:
  - id: filtrer
    brick: core.filterArray
    config:
      from: "@{triggerBody()}"
  - id: notifier
    brick: core.compose
    config:
      value: "@{outputs('filtrer')}"
`;

describe("parseFlowYaml — la porte d entree de la Phase 3", () => {
    it("produit un IR complet depuis un YAML simple", () => {
        const ir = parseFlowYaml(SIMPLE);
        expect(ir.version).toBe(1);
        expect(ir.kind).toBe("workflow");
        expect(ir.metadata.name).toBe("Relancer les demandes en attente");
        expect(ir.metadata.sourceId).toBeTruthy();
        // 1 trigger + 2 actions
        expect(ir.nodes).toHaveLength(3);
        expect(ir.nodes[0].brick).toBe("core.recurrenceTrigger");
    });

    it("chaine les actions en edges de controle : trigger -> a1 -> a2", () => {
        const ir = parseFlowYaml(SIMPLE);
        const control = ir.edges.filter((edge) => edge.kind === "control");
        expect(control).toHaveLength(2);
        const pair = (edge: { from: string; to: string }) => `${edge.from}->${edge.to}`;
        const pairs = control.map(pair);
        expect(pairs).toContain("trigger->filtrer");
        expect(pairs).toContain("filtrer->notifier");
    });

    it("un IR valide est produit : validateIR ne signale rien", () => {
        const ir = parseFlowYaml(SIMPLE);
        const report = validateIR(ir);
        expect(report.valid).toBe(true);
        expect(report.errors).toHaveLength(0);
    });

    it("imbrication : les actions d un conteneur deviennent des noeuds enfants", () => {
        const NESTED = `
name: Boucle sur les demandes
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: get
    brick: core.parseJson
    config: { content: "@{triggerBody()}" }
  - id: boucle
    brick: control.foreach
    config: { foreach: "@{outputs('get')}" }
    actions:
      - id: interne
        brick: core.compose
        config: { value: "@{items()}" }
`;
        const ir = parseFlowYaml(NESTED);
        expect(ir.nodes.map((n) => n.id).sort()).toEqual(["boucle", "get", "interne", "trigger"]);
        const containment = ir.edges.filter((edge) => edge.kind === "contains");
        expect(containment).toHaveLength(1);
        expect(containment[0].from).toBe("boucle");
        expect(containment[0].to).toBe("interne");
    });

    it("condition : les branches true/false deviennent des enfants avec la bonne branch", () => {
        const CONDITION = `
name: Verifier la demande
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: check
    brick: control.condition
    config: { expression: "@equals(triggerBody()?['status'], 'Ready')" }
    branches:
      - name: true
        actions:
          - id: yes_action
            brick: core.compose
            config: { value: "ready" }
      - name: false
        actions:
          - id: no_action
            brick: core.compose
            config: { value: "not ready" }
`;
        const ir = parseFlowYaml(CONDITION);
        expect(ir.nodes.map((n) => n.id).sort()).toEqual(["check", "no_action", "trigger", "yes_action"]);
        const containment = ir.edges.filter((edge) => edge.kind === "contains");
        const branchOf = (to: string) => containment.find((edge) => edge.to === to)?.branch;
        expect(branchOf("yes_action")).toBe(String(true));
        expect(branchOf("no_action")).toBe(String(false));
        // validation compilateur : aucune issue de branche
        expect(ir.edges.filter((e) => e.kind === "contains" && !e.branch)).toHaveLength(0);
    });

    it("refuse un YAML sans trigger avec un code catalogue (D6)", () => {
        const NO_TRIGGER = `
name: Sans trigger
actions:
  - id: seule
    brick: core.compose
    config: {}
`;
        expect(() => parseFlowYaml(NO_TRIGGER)).toThrowError(/TRIGGER_COUNT/);
    });

    it("refuse un brick inconnu avec UNSUPPORTED_BRICK", () => {
        const UNKNOWN = `
name: Brick inconnu
trigger:
  brick: core.manualTrigger
  config: {}
actions:
  - id: x
    brick: paquet.invente
    config: {}
`;
        expect(() => parseFlowYaml(UNKNOWN)).toThrowError(/UNSUPPORTED_BRICK/);
    });
});
