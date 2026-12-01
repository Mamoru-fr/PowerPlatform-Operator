import { describe, expect, it } from "vitest";
import { generateCommandsReference, generateBricksReference } from "../../lib/docs/reference-generator.js";

describe("docs/reference-generator", () => {
    it("accepts an injected registry (no application import inside lib)", () => {
        const fakeRegistry = {
            list(): Array<{ id: string; description: string; effect: string }> {
                return [
                    { id: "b.command", description: "B test command.", effect: "READ" },
                    { id: "a.command", description: "A test command.", effect: "WRITE" },
                ];
            },
        };
        const md = generateCommandsReference(fakeRegistry);
        expect(md).toContain("2 commandes enregistrées");
        const aIndex = md.indexOf("`a.command`");
        const bIndex = md.indexOf("`b.command`");
        expect(aIndex).toBeGreaterThan(-1);
        expect(aIndex).toBeLessThan(bIndex); // sorted by id
    });

    it("renders the brick table from the manifest list", () => {
        const md = generateBricksReference();
        expect(md).toContain("| Brique |");
        expect(md).toContain("`core.compose`");
    });
});
