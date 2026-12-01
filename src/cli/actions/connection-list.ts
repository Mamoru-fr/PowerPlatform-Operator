import { runCommand } from "../../application/run.js";
import type { ConnectionListOutput } from "../../application/controllers/connection-list.js";

/**
 * Action CLI `connection list` : les références de connexion de solution
 * de l'environnement — la liste que l'authoring déclare dans `connections:`.
 * Testable sans effet de bord (main() du CLI s'exécute à l'import).
 * Retourne false si la commande n'est pas list (le dispatch continue).
 */
export async function handleConnectionListCommand(domain: string, command: string): Promise<boolean> {
    if (domain !== "connection" || command !== "list") {
        return false;
    }
    const result = await runCommand<void, ConnectionListOutput>("connection.list", undefined);
    if (!result.ok) {
        console.error(JSON.stringify(result, null, 2));
        process.exitCode = 1;
        return true;
    }
    console.log(`=== RÉFÉRENCES DE CONNEXION (${result.data.count}) — déclarables dans connections: ===`);
    for (const reference of result.data.references) {
        const api = reference.connectorApi.split("/").pop() ?? reference.connectorApi;
        console.log(`  ${reference.logicalName}  [${api}]`);
    }
    return true;
}
