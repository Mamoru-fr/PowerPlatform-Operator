import { describe, expect, it } from "vitest";
import type { OperatorIR } from "../../../lib/ir/model.js";
import type { CommandRegistry } from "../../../lib/application/registry.js";
import { getCommandRegistry } from "../../../lib/application/default-registry.js";
import { runCommand } from "../../../lib/application/run.js";
import type { IRValidateOutput } from "../../../lib/application/controllers/ir.js";
import type { CompileValidateOutput } from "../../../lib/application/controllers/compile.js";

const registry: CommandRegistry = getCommandRegistry();

function minimalIR(): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test-flow", name: "Test flow" },
        nodes: [
            {
                id: "trigger",
                brick: "core.manualTrigger",
                label: "Manual",
                support: "native",
                risk: "LOW",
                config: {},
            },
            {
                id: "compose",
                brick: "core.compose",
                label: "Compose",
                support: "native",
                risk: "LOW",
                config: {},
            },
        ],
        edges: [
            { from: "trigger", to: "compose", kind: "control" },
        ],
        warnings: [],
        risk: "LOW",
    };
}

describe("controller ir.validate", () => {
    it("answers ok:true with a valid report on a minimal IR", async () => {
        const result = await runCommand<OperatorIR, IRValidateOutput>("ir.validate", minimalIR(), { registry });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.valid).toBe(true);
            expect(result.data.errors).toHaveLength(0);
            expect(result.data.stats.nodes).toBe(2);
            expect(result.data.stats.edges).toBe(1);
        }
    });

    it("keeps an invalid IR a successful command — the issues travel in data", async () => {
        const broken = minimalIR();
        broken.edges.push({ from: "trigger", to: "ghost", kind: "control" });
        const result = await runCommand<OperatorIR, IRValidateOutput>("ir.validate", broken, { registry });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.valid).toBe(false);
            expect(result.data.errors).toHaveLength(1);
            expect(result.data.errors[0]).toContain("ghost");
        }
    });
});

describe("controller compile.validate", () => {
    it("reports TRIGGER_COUNT when the IR has no trigger", async () => {
        const noTrigger = minimalIR();
        noTrigger.nodes = noTrigger.nodes.filter((node) => node.id !== "trigger");
        const result = await runCommand<OperatorIR, CompileValidateOutput>("compile.validate", noTrigger, { registry });
        expect(result.ok).toBe(true);
        if (result.ok) {
            const codes = result.data.issues.map((issue) => issue.code);
            expect(codes).toContain("TRIGGER_COUNT");
        }
    });

    it("reports no issues on a minimal trigger + compose IR", async () => {
        const result = await runCommand<OperatorIR, CompileValidateOutput>("compile.validate", minimalIR(), { registry });
        expect(result.ok).toBe(true);
        if (result.ok) {
            const errors = result.data.issues.filter((issue) => issue.level === "error");
            expect(errors).toHaveLength(0);
        }
    });
});
