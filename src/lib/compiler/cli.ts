import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../core/config.js";
import { explainIssues } from "../core/errors.js";
import type { OperatorIR } from "../ir/model.js";
import { validateCompilableIR } from "./validate.js";
import { compileIR } from "./build.js";
import { roundtripIR } from "./roundtrip.js";
const command = process.argv[2];
function required(name: string) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Missing ${name}.`);
    return value;
}
async function load() {
    return JSON.parse(await readFile(required("IR_FILE"), "utf8")) as OperatorIR;
}
async function main() {
    const ir = await load();
    if (command === "validate") {
        const result = validateCompilableIR(ir);
        // Decision D6: validation output never shows a bare code —
        // each issue carries its human-readable message and suggestion.
        console.log(JSON.stringify({ ...result, issues: explainIssues(result.issues) }, null, 2));
        if (!result.valid)
            process.exitCode = 2;
        return;
    }
    const dir = resolve(config.outputDir, "compiler");
    await mkdir(dir, { recursive: true });
    if (command === "build") {
        const artifact = compileIR(ir);
        await writeFile(resolve(dir, "clientdata.json"), JSON.stringify(JSON.parse(artifact.clientdata), null, 2));
        await writeFile(resolve(dir, "definition.json"), JSON.stringify(artifact.definition, null, 2));
        await writeFile(resolve(dir, "compile-report.json"), JSON.stringify(artifact.report, null, 2));
        console.log(JSON.stringify({ success: true, output: dir, ...artifact.report }, null, 2));
        return;
    }
    if (command === "roundtrip") {
        const report = roundtripIR(ir);
        await writeFile(resolve(dir, "roundtrip-report.json"), JSON.stringify(report, null, 2));
        console.log(JSON.stringify({ equivalent: report.equivalent, differences: report.differences, sourceNodes: report.source.nodes.length, reconstructedNodes: report.reconstructed.nodes.length, output: resolve(dir, "roundtrip-report.json") }, null, 2));
        if (!report.equivalent)
            process.exitCode = 3;
        return;
    }
    throw new Error("Usage: compile validate|build|roundtrip");
}
main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});