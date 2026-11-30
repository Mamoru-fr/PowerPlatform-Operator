import { describe, expect, it } from "vitest";
import type { OperatorIR, IRNode, IREdge } from "../../../lib/ir/model.js";
import { validateCompilableIR } from "../../../lib/compiler/validate.js";

function node(id: string, brick: string, config: Record<string, unknown> = {}): IRNode {
    return {
        id,
        brick,
        label: id,
        support: "native",
        risk: "LOW",
        config,
    };
}

function edge(from: string, to: string, kind: IREdge["kind"], extra: Partial<IREdge> = {}): IREdge {
    return { from, to, kind, ...extra };
}

function ir(nodes: IRNode[], edges: IREdge[]): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "unit-test", name: "unit-test" },
        nodes,
        edges,
        warnings: [],
        risk: "LOW",
    };
}

const TRIGGER = node("trigger", "core.manualTrigger");

describe("compiler/validate — cas valide", () => {
    it("un IR minimal (trigger + compose) passe sans issue", () => {
        const result = validateCompilableIR(ir([TRIGGER, node("done", "core.compose", { value: "ok" })], [edge("trigger", "done", "control", { statuses: ["Succeeded"] })]));
        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
        expect(result.unsupportedNodes).toBe(0);
    });
});

describe("compiler/validate — intégrité de contenance (durcissement A2)", () => {
    it("CONTAINMENT_PARENT_INVALID : une arête contains doit partir d'un conteneur", () => {
        const result = validateCompilableIR(ir(
            [TRIGGER, node("compose1", "core.compose", { value: "x" }), node("inner", "core.compose", { value: "y" })],
            [edge("compose1", "inner", "contains")],
        ));
        expect(result.issues.some((issue) => issue.code === "CONTAINMENT_PARENT_INVALID")).toBe(true);
    });

    it("CONTAINMENT_CHILD_INVALID : un trigger ne peut pas être imbriqué", () => {
        const condition = node("check", "control.condition", { expression: "@equals(1, 1)" });
        const nestedTrigger = node("nestedTrigger", "core.recurrenceTrigger", {
            recurrence: { frequency: "Minute", interval: 5 },
        });
        const result = validateCompileNested(condition, nestedTrigger);
        expect(result.issues.some((issue) => issue.code === "CONTAINMENT_CHILD_INVALID")).toBe(true);
    });

    it("MULTIPLE_PARENTS : un nœud ne peut pas appartenir à deux conteneurs", () => {
        const condition = node("check", "control.condition", { expression: "@equals(1, 1)" });
        const scope = node("block", "control.scope");
        const shared = node("shared", "core.compose", { value: "x" });
        const result = validateCompilableIR(ir(
            [TRIGGER, condition, scope, shared],
            [
                edge("trigger", "check", "control", { statuses: ["Succeeded"] }),
                edge("trigger", "block", "control", { statuses: ["Succeeded"] }),
                edge("check", "shared", "contains", { branch: "true" }),
                edge("block", "shared", "contains"),
            ],
        ));
        expect(result.issues.some((issue) => issue.code === "MULTIPLE_CONTAINER_PARENTS")).toBe(true);
    });

    it("CONTAINMENT_CYCLE : un cycle de contenance est détecté (DFS)", () => {
        const a = node("a", "control.foreach");
        const b = node("b", "control.condition", { expression: "@equals(1, 1)" });
        const result = validateCompilableIR(ir(
            [TRIGGER, a, b],
            [
                edge("a", "b", "contains"),
                edge("b", "a", "contains", { branch: "true" }),
            ],
        ));
        expect(result.issues.some((issue) => issue.code === "CONTAINMENT_CYCLE")).toBe(true);
    });
});

describe("compiler/validate — rejets par brique (négatifs obligatoires)", () => {
    it("TRIGGER_COUNT : zéro ou deux triggers sont rejetés", () => {
        const noTrigger = validateCompilableIR(ir([node("done", "core.compose", { value: "x" })], []));
        expect(noTrigger.issues.some((issue) => issue.code === "TRIGGER_COUNT")).toBe(true);

        const twoTriggers = validateCompilableIR(ir([
            TRIGGER,
            node("second", "core.recurrenceTrigger", { recurrence: { frequency: "Day", interval: 1 } }),
        ], []));
        expect(twoTriggers.issues.some((issue) => issue.code === "TRIGGER_COUNT")).toBe(true);
    });

    it("UNSUPPORTED_BRICK pour une brique hors registre", () => {
        const result = validateCompilableIR(ir([TRIGGER, node("weird", "core.briqueInconnue")], []));
        expect(result.issues.some((issue) => issue.code === "UNSUPPORTED_BRICK")).toBe(true);
    });

    it("CRITICAL_BRICK_DISABLED : deleteRow est refusé explicitement", () => {
        const result = validateCompilableIR(ir([TRIGGER, node("del", "dataverse.deleteRow")], []));
        expect(result.issues.some((issue) => issue.code === "CRITICAL_BRICK_DISABLED")).toBe(true);
        expect(result.valid).toBe(false);
    });

    it("RESPONSE_STATUS_CODE : manquant et hors borne [100..599] sont rejetés", () => {
        const missing = validateCompilableIR(ir([TRIGGER, node("resp", "core.response", {})], []));
        expect(missing.issues.some((issue) => issue.code === "RESPONSE_STATUS_CODE_MISSING")).toBe(true);

        const invalid = validateCompilableIR(ir([TRIGGER, node("resp", "core.response", { statusCode: 999 })], []));
        expect(invalid.issues.some((issue) => issue.code === "RESPONSE_STATUS_CODE_INVALID")).toBe(true);

        const ok = validateCompiling([node("resp", "core.response", { statusCode: 200 })]);
        expect(ok.issues.some((issue) => issue.code.startsWith("RESPONSE"))).toBe(false);
    });

    it("CHILDFLOW_WORKFLOW_ID : manquant ou non-GUID rejeté", () => {
        const missing = validateCompilableIR(ir([TRIGGER, node("child", "powerautomate.childFlow")], []));
        expect(missing.issues.some((issue) => issue.code === "CHILDFLOW_WORKFLOW_ID_MISSING")).toBe(true);

        const badGuid = validateCompilableIR(ir([TRIGGER, node("child", "powerautomate.childFlow", { workflowId: "pas-un-guid" })], []));
        expect(badGuid.issues.some((issue) => issue.code === "CHILDFLOW_WORKFLOW_ID_INVALID")).toBe(true);
    });

    it("RECURRENCE : schedule manquant, fréquence et intervalle invalides rejetés", () => {
        const missing = validateCompilableIR(ir([node("rec", "core.recurrenceTrigger")], []));
        expect(missing.issues.some((issue) => issue.code === "RECURRENCE_SCHEDULE_MISSING")).toBe(true);

        const badFrequency = validateCompilableIR(ir([node("rec", "core.recurrenceTrigger", { recurrence: { frequency: "Year", interval: 1 } })], []));
        expect(badFrequency.issues.some((issue) => issue.code === "RECURRENCE_FREQUENCY_INVALID")).toBe(true);

        const badInterval = validateCompilableIR(ir([node("rec", "core.recurrenceTrigger", { recurrence: { frequency: "Day", interval: 0 } })], []));
        expect(badInterval.issues.some((issue) => issue.code === "RECURRENCE_INTERVAL_INVALID")).toBe(true);
    });

    it("DANGLING_EDGE : une arête vers un nœud manquant est rejetée", () => {
        const result = validateCompilableIR(ir([TRIGGER], [edge("trigger", "fantome", "control")]));
        expect(result.issues.some((issue) => issue.code === "DANGLING_EDGE")).toBe(true);
    });
});

function validateCompileNested(container: IRNode, nested: IRNode) {
    return validateCompilableIR(ir(
        [TRIGGER, container, nested],
        [edge("trigger", container.id, "control", { statuses: ["Succeeded"] }), edge(container.id, nested.id, "contains", { branch: "true" })],
    ));
}

function validateCompiling(nodes: IRNode[]) {
    const edges = [edge("trigger", nodes[0].id, "control", { statuses: ["Succeeded"] })];
    return validateCompilableIR(ir([TRIGGER, ...nodes], edges));
}
