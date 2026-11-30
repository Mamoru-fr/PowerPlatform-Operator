import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { parseFlowYaml } from "../../lib/authoring/yaml-parser.js";
import { irToYaml } from "../../lib/authoring/yaml-exporter.js";
import type { OperatorIR } from "../../lib/ir/model.js";

function sampleIR(): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "flow-test", name: "Flow test" },
        nodes: [
            { id: "trigger", brick: "core.manualTrigger", label: "Trigger", support: "native", risk: "LOW", config: {} },
            { id: "filtrer", brick: "core.filterArray", label: "Filtrer", support: "native", risk: "LOW", config: { from: "@{triggerBody()}" } },
            { id: "notifier", brick: "core.compose", label: "Notifier", support: "native", risk: "LOW", config: { value: "ok" } },
        ],
        edges: [
            { from: "trigger", to: "filtrer", kind: "control" },
            { from: "filtrer", to: "notifier", kind: "control" },
        ],
        warnings: [],
        risk: "LOW",
    };
}

describe("irToYaml — l'exporter (IR -> YAML)", () => {
    it("produit un YAML qui repasse par parseFlowYaml sans perte", () => {
        const ir = sampleIR();
        const yaml = irToYaml(ir);
        const irPrime = parseFlowYaml(yaml);
        // même nombre de noeuds, mêmes ids, mêmes bricks
        expect(irPrime.nodes.map((n) => n.id).sort()).toEqual(ir.nodes.map((n) => n.id).sort());
        expect(irPrime.nodes.map((n) => n.brick).sort()).toEqual(ir.nodes.map((n) => n.brick).sort());
    });

    it("le YAML produit est une chaine lisible avec le nom du flow", () => {
        const yaml = irToYaml(sampleIR());
        expect(yaml).toContain("name:");
        expect(yaml).toContain("trigger:");
        expect(yaml).toContain("actions:");
    });
});
