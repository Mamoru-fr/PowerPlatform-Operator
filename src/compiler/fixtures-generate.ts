import { mkdir, readdir, writeFile } from "node:fs/promises";
import { FIXTURES } from "./fixtures-bundle.js";

/**
 * Materialises the examples/ fixtures from the versioned bundle.
 *
 * The examples/ directory is gitignored: locally it is a cache, in CI this
 * command runs before the suites so the artifacts are ephemeral (the runner
 * discards the workspace). The sweep keeps the contract: any file present in
 * examples/ but absent from the bundle is a failure, and vice versa.
 */

const EXAMPLES_DIR = "examples";

async function main(): Promise<void> {
    await mkdir(EXAMPLES_DIR, { recursive: true });
    for (const [name, content] of Object.entries(FIXTURES)) {
        await writeFile(`${EXAMPLES_DIR}/${name}`, content);
    }
    const written = (await readdir(EXAMPLES_DIR)).filter((name) => name.endsWith(".json"));
    const bundleNames = Object.keys(FIXTURES).sort();
    const unexpected = written.filter((name) => !FIXTURES[name]).sort();
    const missing = bundleNames.filter((name) => !written.includes(name));
    if (unexpected.length > 0 || missing.length > 0) {
        throw new Error(
            `examples/ out of sync with the bundle — unexpected: [${unexpected.join(", ")}], missing: [${missing.join(", ")}]. ` +
            "The bundle is the source: fix the bundle or remove the stray files.",
        );
    }
    console.log(`fixtures:generate — ${written.length} files written to ${EXAMPLES_DIR}/ (ephemeral artifacts, never committed)`);
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
