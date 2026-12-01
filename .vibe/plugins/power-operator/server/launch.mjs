// Trace de diagnostic (temporaire) : journalise argv + env reçu, puis continue normalement.
import { appendFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// server -> power-operator -> plugins -> .vibe -> racine du repo (4 niveaux)
const repoRoot = resolve(here, "../../../..");
try {
    appendFileSync("/tmp/ppo-plugin-trace.log", JSON.stringify({
        at: new Date().toISOString(),
        argv: process.argv,
        cwd: process.cwd(),
        pluginRoot: process.env.PLUGIN_ROOT ?? "(absent)",
        pluginData: process.env.PLUGIN_DATA ?? "(absent)",
    }, null, 1) + "\n");
} catch { /* diagnostic seulement */ }

const child = spawn(process.execPath, [
    resolve(repoRoot, "node_modules/tsx/dist/cli.mjs"),
    resolve(repoRoot, "src/cli/mcp-cli.ts"),
], { stdio: "inherit", cwd: repoRoot, env: process.env });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
