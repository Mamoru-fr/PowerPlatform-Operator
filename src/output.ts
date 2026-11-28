import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "./config.js";
const safe = (v: string) => v.replace(/[^a-zA-Z0-9._-]+/g, "_");
export async function saveExecution(command: string, rows: unknown[], meta: Record<string, unknown> = {}) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = resolve(config.outputDir, "executions", `${stamp}_${safe(command)}`);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, "results.json"), JSON.stringify(rows, null, 2));
    await writeFile(resolve(dir, "results.ndjson"), rows.map(x => JSON.stringify(x)).join("\n") + (rows.length ? "\n" : ""));
    await writeFile(resolve(dir, "metadata.json"), JSON.stringify({ command, count: rows.length, createdAt: new Date().toISOString(), ...meta }, null, 2));
    return dir;
}