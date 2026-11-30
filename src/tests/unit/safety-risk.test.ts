import { describe, expect, it } from "vitest";
import { classify } from "../../../lib/safety/risk.js";
import type { SemanticPatch } from "../../../lib/flows/patcher.js";

describe("safety/risk — classification des patchs", () => {
  it("une mise à jour d'entrée d'action est LOW", () => {
    const patch: SemanticPatch = {
      kind: "updateActionInput",
      actionName: "compose1",
      before: "a",
      after: "b",
    };
    expect(classify(patch)).toBe("LOW");
  });

  it("tout kind inconnu est traité HIGH par défaut (prudence)", () => {
    const exotic = { kind: "deleteEverything" } as unknown as SemanticPatch;
    expect(classify(exotic)).toBe("HIGH");
  });
});
