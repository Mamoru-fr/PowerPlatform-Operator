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

    it("detecte un déplacement d'action entre conteneurs (structure, pas seulement les noeuds)", () => {
        // La leçon des composes perdus : un noeud déplacé hors d'une boucle
        // existe toujours — seule l'arête contains disparaît. Le plan doit
        // le montrer, pas répondre "ce push ne change rien".
        const live = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach" },
            { id: "actions/Current_item", brick: "core.compose" },
            { id: "actions/Named_item", brick: "core.compose" },
        ]);
        live.edges = [
            { from: "trigger:manual", to: "actions/Process_items", kind: "control" },
            { from: "actions/Process_items", to: "actions/Current_item", kind: "contains" },
            { from: "actions/Process_items", to: "actions/Named_item", kind: "contains" },
        ];
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach" },
            { id: "actions/Current_item", brick: "core.compose" },
            { id: "actions/Named_item", brick: "core.compose" },
        ]);
        proposed.edges = [
            { from: "trigger:manual", to: "actions/Process_items", kind: "control" },
            { from: "actions/Process_items", to: "actions/Current_item", kind: "contains" },
            // Named_item est ressorti de la boucle : plus d'arête contains.
            { from: "trigger:manual", to: "actions/Named_item", kind: "control" },
        ];
        const plan = planPushDiff(live, proposed);
        expect(plan.moved.map((m) => m.id)).toContain("actions/Named_item");
        expect(plan.added).toHaveLength(0);
        expect(plan.removed).toHaveLength(0);
    });

    it("ignore le bruit d'enrichissement de l'importer (powerAutomateType/parentId/container)", () => {
        const live = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
        ]);
        // L'importer projette le flow live avec ses clés d'enrichissement.
        (live.nodes[1].config as Record<string, unknown>).powerAutomateType = "Compose";
        (live.nodes[1].config as Record<string, unknown>).parentId = null;
        (live.nodes[1].config as Record<string, unknown>).container = null;
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
        ]);
        const plan = planPushDiff(live, proposed);
        expect(plan.changed).toHaveLength(0);
        expect(plan.summary).toContain("ne change rien");
    });

    it("réconcilie un IR d'authoring en ids plats avec un flow live en ids hiérarchiques", () => {
        // Schéma canonique = hiérarchique (l'importer, comme Power Automate).
        // Un IR écrit de zéro en ids plats ne doit pas exploser le diff :
        // même action = même action, pas "tout ajouté + tout supprimé".
        const live = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach", config: { foreach: "@createArray('A','B')" } },
            { id: "actions/Process_items/actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
            { id: "actions/Process_items/actions/Named_item", brick: "core.compose", config: { value: "@items('Process_items')" } },
        ]);
        live.edges = [
            { from: "actions/Process_items", to: "actions/Process_items/actions/Current_item", kind: "contains", branch: "body" },
            { from: "actions/Process_items", to: "actions/Process_items/actions/Named_item", kind: "contains", branch: "body" },
            { from: "trigger:manual", to: "actions/Process_items", kind: "control" },
        ];
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Process_items", brick: "control.foreach", config: { foreach: "@createArray('A','B')" } },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
            { id: "actions/Named_item", brick: "core.compose", config: { value: "@items('Process_items')" } },
        ]);
        proposed.edges = [
            { from: "actions/Process_items", to: "actions/Current_item", kind: "contains", branch: "body" },
            { from: "trigger:manual", to: "actions/Process_items", kind: "control" },
            { from: "actions/Current_item", to: "actions/Named_item", kind: "control" },
        ];
        const plan = planPushDiff(live, proposed);
        expect(plan.added).toHaveLength(0);
        expect(plan.removed).toHaveLength(0);
        expect(plan.changed).toHaveLength(0);
        // Named_item a perdu son arête contains côté authoring : déplacée hors boucle.
        expect(plan.moved.map((m) => m.id)).toContain("actions/Process_items/actions/Named_item");
    });

    it("ne réconcilie pas en cas d'ambiguïté (deux actions au même nom court)", () => {
        const live = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/LoopA/actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
            { id: "actions/LoopB/actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
        ]);
        const proposed = ir("Odyssée - Send Demande to Validation", [
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/Current_item", brick: "core.compose", config: { value: "@item()" } },
        ]);
        const plan = planPushDiff(live, proposed);
        // Ambigu : l'action plate ne correspond à rien de sûr -> visible en ajout,
        // les deux live en suppression. Jamais de supposition silencieuse.
        expect(plan.added.map((a) => a.id)).toContain("actions/Current_item");
        expect(plan.removed).toHaveLength(2);
    });
});
