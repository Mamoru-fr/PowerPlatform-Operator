import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import type { CommandResult } from "../../application/result.js";

/**
 * Phase M — le pont IA. Le serveur MCP expose exactement DEUX tools :
 *
 *  - operator_list : le catalogue des commandes (depuis le registre réel) ;
 *  - operator_run  : le dispatch, QUI PASSE PAR runCommand — le même chef
 *    de gare que le CLI (policy WRITE/CRITICAL, CommandResult D9, contexte
 *    D7). L'IA ne court-circuite rien : elle refuse comme le CLI refuse,
 *    elle répond dans la même langue.
 *
 * Aucune commande n'est exposée individuellement : le catalogue évolue
 * sans changer le protocole, et la policy reste à un seul endroit.
 */
export function createOperatorMcpServer(): McpServer {
    const server = new McpServer(
        { name: "power-operator", version: "2.6.0" },
        { instructions: "Power Operator — control plane Power Platform. Start with operator_run id 'operator.whoami' to check identity, operator_list to discover commands, operator_help on any command before using it, then operator_run. WRITE commands require confirmWrite=true, CRITICAL also confirmCritical=true — pass confirmations only when the human asked for the action." },
    );

    server.registerTool(
        "operator_list",
        {
            title: "List Operator commands",
            description: "List every Power Operator command with its id, description and effect (READ/WRITE/CRITICAL). READ = safe; WRITE requires confirmWrite in operator_run; CRITICAL also requires confirmCritical.",
            inputSchema: {},
        },
        async () => {
            const result: CommandResult<Array<{ id: string; description: string; effect: string }>> = {
                ok: true,
                data: getCommandRegistry().list(),
            };
            return { content: [{ type: "text", text: JSON.stringify(result) }] };
        },
    );

    server.registerTool(
        "operator_run",
        {
            title: "Run an Operator command",
            description: "Execute one Power Operator command by id (see operator_list). Answers a CommandResult: {ok:true,data} or {ok:false,code,message,suggestion}. WRITE commands are refused without confirmWrite=true; CRITICAL commands also need confirmCritical=true.",
            inputSchema: {
                command: z.string().describe("The command id, e.g. 'flow.inspect'"),
                input: z.unknown().optional().describe("The command input object (command-specific); omit for commands without input"),
                confirmWrite: z.boolean().optional().describe("Explicit write confirmation — required for WRITE commands"),
                confirmCritical: z.boolean().optional().describe("Explicit critical confirmation — required for CRITICAL commands (in addition to confirmWrite)"),
            },
        },
        async (args) => {
            const { command, input, confirmWrite, confirmCritical } = args as {
                command: string;
                input?: unknown;
                confirmWrite?: boolean;
                confirmCritical?: boolean;
            };
            const result = await runCommand(command, input, {
                confirmedWrite: confirmWrite === true,
                confirmedCritical: confirmCritical === true,
            });
            return { content: [{ type: "text", text: JSON.stringify(result) }], isError: !result.ok };
        },
    );

    server.registerTool(
        "operator_help",
        {
            title: "Explain one Operator command",
            description: "Explain ONE Power Operator command: description, effect, what its input must look like (field names + shape), a copyable example, and whether it runs through operator_run or only via its CLI script. Call this BEFORE the first operator_run of any command you have not used yet.",
            inputSchema: {
                command: z.string().describe("The command id to explain, e.g. 'flow.plan'"),
            },
        },
        async (args) => {
            const { command } = args as { command: string };
            const registry = getCommandRegistry();
            const descriptor = registry.list().find((entry) => entry.id === command);
            if (!descriptor) {
                const result = {
                    ok: false as const,
                    code: "COMMAND_NOT_FOUND",
                    message: `Unknown command '${command}'.`,
                    suggestion: "Call operator_list to see the exact command ids.",
                };
                return { content: [{ type: "text", text: JSON.stringify(result) }], isError: true };
            }
            const help = descriptor.help ?? {};
            const result = {
                ok: true as const,
                data: {
                    id: descriptor.id,
                    description: descriptor.description,
                    effect: descriptor.effect,
                    runnableThroughOperatorRun: !help.catalogOnly,
                    input: help.input ?? "(no input hint recorded — inspect the controller source)",
                    example: help.example,
                    confirmation: descriptor.effect === "READ"
                        ? "none"
                        : descriptor.effect === "WRITE"
                            ? "confirmWrite: true required"
                            : "confirmWrite: true AND confirmCritical: true required",
                },
            };
            return { content: [{ type: "text", text: JSON.stringify(result) }] };
        },
    );

    return server;
}
