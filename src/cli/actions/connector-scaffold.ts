import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { scaffoldBrick } from "../../lib/connectors/scaffold.js";
import type { ScaffoldInput } from "../../lib/connectors/scaffold.js";

/**
 * Action CLI `connector scaffold` : génère le squelette complet d'une
 * brique OpenAPI dédiée depuis un contrat réel (SCAFFOLD_FILE = JSON
 * ScaffoldInput) et l'écrit dans output/connector-scaffold/<brickId>.md.
 * Testable sans effet de bord. Retourne false si la commande n'est pas
 * scaffold (le dispatch continue).
 */
export async function handleConnectorScaffoldCommand(command: string): Promise<boolean> {
    if (command !== "scaffold") {
        return false;
    }
    const scaffoldFile = process.env.SCAFFOLD_FILE;
    if (!scaffoldFile) {
        throw new Error("Missing environment variable: SCAFFOLD_FILE (JSON ScaffoldInput).");
    }
    const input = JSON.parse(readFileSync(scaffoldFile, "utf8")) as ScaffoldInput;
    const scaffold = scaffoldBrick(input);
    const directory = resolve("output/connector-scaffold");
    mkdirSync(directory, { recursive: true });
    const target = resolve(directory, `${input.brickId.replace(/\./g, "-")}.md`);
    writeFileSync(target, [
        `# Squelette de brique — ${input.brickId}`,
        "",
        ...scaffold.instructions,
        "",
    ].join("\n"));
    console.log(`Squelette écrit : ${target}`);
    console.log(`Blocs générés : manifeste, OPERATION_HOSTS, NATIVE_OPENAPI_BRICKS, REQUIRED_PARAMETERS, fixture matrice.`);
    return true;
}
