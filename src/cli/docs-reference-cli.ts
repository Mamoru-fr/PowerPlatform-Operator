import { resolve } from "node:path";
import { getCommandRegistry } from "../application/default-registry.js";
import { writeReferenceDocs } from "../lib/docs/reference-generator.js";

/**
 * Point d'entrée CLI de la documentation de référence (M2 : la couche
 * apps/CLI est la seule autorisée à assembler application + lib).
 */
async function main(): Promise<void> {
    const targetDir = resolve(process.cwd(), "docs", "reference");
    const written = writeReferenceDocs(targetDir, getCommandRegistry());
    console.log(`bricks.md   -> ${written.bricks}`);
    console.log(`commands.md -> ${written.commands}`);
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
