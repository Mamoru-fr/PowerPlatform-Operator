import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(path, "utf8");

describe("live solution regression entry points", () => {
    it("registers the generic command and its existing implementation", () => {
        const manifest: { scripts: Record<string, string> } = JSON.parse(read("package.json"));
        expect(manifest.scripts["regression:live-solution"]).toBe(
            "tsx src/lib/workspace/live-solution-regression.ts",
        );
        expect(existsSync("src/lib/workspace/live-solution-regression.ts")).toBe(true);
    });

    it.each(["sh", "ps1"])("connects the %s wrapper to its suite and command", (extension) => {
        const wrapper = `live-solution-regression.${extension}`;
        expect(read(`scripts/${wrapper}`)).toContain("run regression:live-solution");
        expect(read(`scripts/regression-all.${extension}`)).toContain(`"${wrapper}"`);
    });

    it("runs the generic command in the live workflow", () => {
        expect(read(".github/workflows/live.yml")).toContain("run: npm run regression:live-solution");
    });
});
