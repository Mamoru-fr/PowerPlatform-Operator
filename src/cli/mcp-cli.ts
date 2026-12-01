import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createOperatorMcpServer } from "../lib/mcp/server.js";

/**
 * Phase M — point d'entrée du serveur MCP (transport stdio).
 * Déclaration client (Claude Desktop, etc.) :
 *   { "command": "npx", "args": ["tsx", "<repo>/src/cli/mcp-cli.ts"] }
 */
async function main(): Promise<void> {
    const server = createOperatorMcpServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("[power-operator] MCP server ready on stdio.");
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
