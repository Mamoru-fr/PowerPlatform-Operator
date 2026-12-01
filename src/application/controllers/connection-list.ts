import type { ApplicationCommand } from "../command.js";
import { listConnectionReferences } from "../../lib/flows/repository.js";

export interface ConnectionListOutput {
    references: Array<{
        logicalName: string;
        connectorApi: string;
        connectionId: string | null;
    }>;
    count: number;
}

/**
 * Les références de connexion de solution de l'environnement — ce sont
 * elles que l'authoring déclare dans sa section `connections:` pour que
 * les flows créés arrivent branchés (leçon C1 d'Alexis).
 */
export const connectionListCommand: ApplicationCommand<void, ConnectionListOutput> = {
    id: "connection.list",
    description: "List the environment's solution connection references.",
    effect: "READ",
    help: {
        input: "none — lists the whole environment; use the returned logicalName values in ir.connections.",
        example: undefined,
    },
    async execute(): Promise<ConnectionListOutput> {
        const rows = await listConnectionReferences();
        return {
            references: rows.map((row) => ({
                logicalName: row.connectionreferencelogicalname,
                connectorApi: row.connectorid,
                connectionId: row.connectionid,
            })),
            count: rows.length,
        };
    },
};
