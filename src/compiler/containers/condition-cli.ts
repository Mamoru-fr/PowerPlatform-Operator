import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildConditionArtifact, roundtripConditionDocument, validateConditionDocument, type ConditionDocument, } from "./condition.js";
async function main() {
    const mode = process.argv[2];
    const file = process.env.CONDITION_IR_FILE?.trim();
    if (!file)
        throw new Error("Missing CONDITION_IR_FILE.");
    const document = JSON.parse(await readFile(file, "utf8")) as ConditionDocument;
    const output = path.join(process.cwd(), "output", "condition-compiler");
    await mkdir(output, { recursive: true });
    if (mode === "validate") {
        const result = validateConditionDocument(document);
        console.log(JSON.stringify(result, null, 2));
        if (!result.valid)
            process.exitCode = 1;
        return;
    }
    if (mode === "build") {
        const result = buildConditionArtifact(document);
        await writeFile(path.join(output, "condition-artifact.json"), JSON.stringify(result, null, 2));
        console.log(JSON.stringify({ success: true, output }, null, 2));
        return;
    }
    if (mode === "roundtrip") {
        const result = roundtripConditionDocument(document);
        await writeFile(path.join(output, "condition-roundtrip.json"), JSON.stringify(result, null, 2));
        console.log(JSON.stringify({ equivalent: result.equivalent, output }, null, 2));
        if (!result.equivalent)
            process.exitCode = 1;
        return;
    }
    throw new Error(`Unsupported condition mode '${mode ?? ""}'.`);
}
main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});