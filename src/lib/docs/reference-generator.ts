import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bricks } from "../bricks/sdk.js";
import { getCommandRegistry } from "../../application/default-registry.js";

/**
 * Phase D — la documentation de référence GÉNÉRÉE depuis les registres
 * réels (règle 2 : la carte est un cache — une doc copiée diverge, une
 * doc générée ne peut pas mentir). `npm run docs:reference` régénère
 * bricks.md et commands.md ; toute divergence = il faut régénérer.
 */
export function generateBricksReference(): string {
    const lines: string[] = [
        "# Catalogue des briques (généré)",
        "",
        "> **Généré depuis le registre réel** (`npm run docs:reference`) — ne pas éditer à la main.",
        `> ${bricks.length} briques enregistrées.`,
        "",
        "| Brique | Libellé | Famille | Risque | Support | Types Power Automate |",
        "|---|---|---|---|---|---|",
    ];
    for (const brick of bricks) {
        lines.push(`| \`${brick.id}\` | ${brick.label} | ${brick.category} | ${brick.risk} | ${brick.support} | ${brick.powerAutomateTypes.join(", ")} |`);
    }
    return lines.join("\n") + "\n";
}

export function generateCommandsReference(): string {
    const registry = getCommandRegistry();
    const commands = registry.list();
    const lines: string[] = [
        "# Catalogue des commandes (généré)",
        "",
        "> **Généré depuis le registre réel** (`npm run docs:reference`) — ne pas éditer à la main.",
        `> ${commands.length} commandes enregistrées. Effect = READ (lecture) / WRITE (confirmation requise) / CRITICAL (double confirmation).`,
        "",
        "| Commande | Effect | Description |",
        "|---|---|---|",
    ];
    for (const command of commands) {
        lines.push(`| \`${command.id}\` | ${command.effect} | ${command.description} |`);
    }
    return lines.join("\n") + "\n";
}

export function writeReferenceDocs(targetDir: string): { bricks: string; commands: string } {
    mkdirSync(targetDir, { recursive: true });
    const bricksPath = resolve(targetDir, "bricks.md");
    const commandsPath = resolve(targetDir, "commands.md");
    writeFileSync(bricksPath, generateBricksReference());
    writeFileSync(commandsPath, generateCommandsReference());
    return { bricks: bricksPath, commands: commandsPath };
}

async function main(): Promise<void> {
    const targetDir = resolve(process.cwd(), "docs", "reference");
    const written = writeReferenceDocs(targetDir);
    console.log(`bricks.md   -> ${written.bricks}`);
    console.log(`commands.md -> ${written.commands}`);
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
