import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getApplicationContext } from "../application/context.js";
import { StaticTokenCredential } from "../lib/auth/static-token-credential.js";
import { createOperatorMcpServer } from "../lib/mcp/server.js";

/**
 * Phase M — point d'entrée du serveur MCP (transport stdio).
 * Déclaration client (Claude Desktop, etc.) :
 *   { "command": "node", "args": ["<repo>/node_modules/tsx/dist/cli.mjs", "<repo>/src/cli/mcp-cli.ts"] }
 *
 * D7 — deux modes d'authentification :
 *  - délégué : OPERATOR_ACCESS_TOKEN (JWT) fourni par le client MCP via env —
 *    aucun popup, le token reste en mémoire du processus, expiration lue du
 *    claim `exp` (prévu pour l'UI broker et les agents outillés) ;
 *  - direct (défaut) : popup navigateur à la première commande live.
 */
async function main(): Promise<void> {
    const delegatedToken = process.env.OPERATOR_ACCESS_TOKEN;
    if (delegatedToken && delegatedToken.trim().length > 0) {
        getApplicationContext({ credential: new StaticTokenCredential(delegatedToken.trim()) });
        console.error("[power-operator] MCP server ready on stdio — delegated auth (D7).");
    } else {
        console.error("[power-operator] MCP server ready on stdio — direct auth (browser popup on first live call).");
    }
    const server = createOperatorMcpServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
