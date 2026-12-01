import { describe, expect, it } from "vitest";
import { planPushDiff } from "../../lib/flows/plan-diff.js";
import type { OperatorIR } from "../../lib/ir/model.js";

function ir(name: string, nodes: Array<{ id: string; brick: string; config?: Record<string, unknown> }>): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test", name },
        nodes: nodes.map((n) => ({ ...n, label: n.id, support: "native" as const, risk: "LOW" as const, config: n.config ?? {} })),
        edges: [],
        warnings: [],
        risk: "LOW",
    };
}

const LIVE = ir("Odyssée - Send Demande to Validation", [
    { id: "trigger:manual", brick: "core.manualTrigger" },
    { id: "actions/Process_items", brick: "control.foreach", config: { foreach: "@createArray('A','B')" } },
    { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
    { id: "actions/Named_item", brick: "core.compose", config: { value: "@items('Process_items')" } },
]);

describe("planPushDiff — voir le diff AVANT de toucher le flow live", () => {
    it("signale les actions ajoutées, supprimées et modifiées", () => {
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach", config: { foreach: "@createArray('A','B')" } },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
            { id: "actions/new_action", brick: "core.compose", config: { value: "nouveau" } },
        ]);
        const plan = planPushDiff(LIVE, proposed);
        expect(plan.added.map((a) => a.id)).toContain("actions/new_action");
        expect(plan.removed.map((a) => a.id)).toContain("actions/Named_item");
        expect(plan.changed).toHaveLength(0);
    });

    it("detecte une action modifiée (même id, config différente)", () => {
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach", config: { foreach: "@createArray('X','Y')" } },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
            { id: "actions/Named_item", brick: "core.compose", config: { value: "@items('Process_items')" } },
        ]);
        const plan = planPushDiff(LIVE, proposed);
        expect(plan.changed.map((c) => c.id)).toContain("actions/Process_items");
        expect(plan.added).toHaveLength(0);
        expect(plan.removed).toHaveLength(0);
    });

    it("un plan identique ne propose aucun changement", () => {
        const plan = planPushDiff(LIVE, structuredClone(LIVE));
        expect(plan.added).toHaveLength(0);
        expect(plan.removed).toHaveLength(0);
        expect(plan.changed).toHaveLength(0);
    });
});
