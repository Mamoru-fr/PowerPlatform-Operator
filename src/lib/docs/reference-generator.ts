import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { bricks } from "../bricks/sdk.js";

/**
 * Phase D / M2 — la documentation de référence GÉNÉRÉE depuis les registres
 * réels (règle 2 : la carte est un cache — une doc copiée diverge, une doc
 * générée ne peut pas mentir). `npm run docs:reference` régénère bricks.md
 * et commands.md ; toute divergence = il faut régénérer.
 *
 * Ce module est PUR : le registre de commandes est INJECTÉ (M2 — zéro cycle :
 * lib n'importe pas application). Le point d'entrée CLI vit dans src/cli/.
 */
export interface ListedCommand {
    id: string;
    description: string;
    effect: string;
}

export interface CommandListSource {
    list(): ListedCommand[];
}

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

export function generateCommandsReference(source: CommandListSource): string {
    const commands = [...source.list()].sort((left, right) => left.id.localeCompare(right.id));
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

export function writeReferenceDocs(targetDir: string, source: CommandListSource): { bricks: string; commands: string } {
    mkdirSync(targetDir, { recursive: true });
    const bricksPath = resolve(targetDir, "bricks.md");
    const commandsPath = resolve(targetDir, "commands.md");
    writeFileSync(bricksPath, generateBricksReference());
    writeFileSync(commandsPath, generateCommandsReference(source));
    return { bricks: bricksPath, commands: commandsPath };
}
