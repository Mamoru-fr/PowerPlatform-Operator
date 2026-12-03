import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import type { CommandResult } from "../../application/result.js";
import type { CommandEffect } from "../../application/command.js";

/** Budget de sortie par défaut (caractères) — protège le contexte de l'IA. */
const DEFAULT_OUTPUT_BUDGET_CHARS = 30_000;

interface HumanConfirmation {
    accepted: boolean;
    confirmedCritical: boolean;
    reason?: string;
}

/**
 * Demande la confirmation À L'HUMAIN via elicitation MCP (tranche 3, D7).
 * Un refus, une annulation, un client sans support elicitation ou toute
 * erreur → refus (fail safe) : jamais d'écriture tacite.
 */
async function confirmThroughHuman(server: McpServer, command: string, effect: CommandEffect): Promise<HumanConfirmation> {
    try {
        const write = await server.server.elicitInput({
            message: `Power Operator veut exécuter '${command}' (effect ${effect}) — cela MODIFIE l'environnement. Autoriser ?`,
            requestedSchema: {
                type: "object",
                properties: {
                    confirm: { type: "boolean", title: "Autoriser cette écriture", default: false },
                },
                required: ["confirm"],
            },
        });
        if (write.action !== "accept" || write.content?.confirm !== true) {
            return { accepted: false, confirmedCritical: false, reason: write.action === "accept" ? "write confirmation not granted" : `elicitation ${write.action}` };
        }
        if (effect !== "CRITICAL") {
            return { accepted: true, confirmedCritical: false };
        }
        const critical = await server.server.elicitInput({
            message: `'${command}' est une opération CRITIQUE (double confirmation requise). Confirmer définitivement ?`,
            requestedSchema: {
                type: "object",
                properties: {
                    confirmCritical: { type: "boolean", title: "Confirmer l'opération critique", default: false },
                },
                required: ["confirmCritical"],
            },
        });
        if (critical.action !== "accept" || critical.content?.confirmCritical !== true) {
            return { accepted: false, confirmedCritical: false, reason: critical.action === "accept" ? "critical confirmation not granted" : `critical elicitation ${critical.action}` };
        }
        return { accepted: true, confirmedCritical: true };
    } catch (error: unknown) {
        return {
            accepted: false,
            confirmedCritical: false,
            reason: `elicitation unavailable: ${error instanceof Error ? error.message : String(error)}`,
        };
    }
}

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
        { instructions: "Power Operator — control plane Power Platform. Start with operator_run id 'operator.whoami' to check identity, operator_list to discover commands, operator_help on any command before using it, then operator_run. WRITE commands require confirmWrite=true, CRITICAL also confirmCritical=true — pass confirmations only when the human asked for the action. Glossary: IR = Intermediate Representation — the single normalized flow document that compile/validate/authoring tools all read and write (compile.build compiles IR into Power Automate artifacts; ir.validate checks it). brick = a cataloged, named workflow action unit; a flow is authored as bricks plus edges." },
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
                maxChars: z.number().int().positive().optional().describe("Output budget in characters (default 30000). Above it the answer is truncated with truncated:true, totalChars and a preview — narrow the command input (ids, filters) or raise maxChars to get more."),
            },
        },
        async (args) => {
            const { command, input, confirmWrite, confirmCritical, maxChars } = args as {
                command: string;
                input?: unknown;
                confirmWrite?: boolean;
                confirmCritical?: boolean;
                maxChars?: number;
            };
            // Phase M tranche 3 — la confirmation d'écriture est demandée À
            // L'HUMAIN via elicitation MCP (D7 : le LLM ne s'auto-confirme pas).
            // Les flags explicites restent acceptés (parité CLI) ; sans flag ni
            // elicitation possible, refus — jamais d'écriture tacite.
            let confirmedWrite = confirmWrite === true;
            let confirmedCritical = confirmCritical === true;
            if (!confirmedWrite) {
                const descriptor = getCommandRegistry().list().find((entry) => entry.id === command);
                if (descriptor && descriptor.effect !== "READ") {
                    const elicitation = await confirmThroughHuman(server, command, descriptor.effect);
                    if (!elicitation.accepted) {
                        const denial = {
                            ok: false as const,
                            code: "WRITE_CONFIRMATION_DENIED",
                            message: `L'humain a refusé (ou n'a pas pu confirmer) l'écriture '${command}'.`,
                            suggestion: "Redemander la confirmation à l'humain, puis relancer operator_run avec confirmWrite: true — ou abandonner l'action.",
                            details: elicitation.reason ? { reason: elicitation.reason } : undefined,
                        };
                        return { content: [{ type: "text", text: JSON.stringify(denial) }], isError: true };
                    }
                    confirmedWrite = true;
                    confirmedCritical = elicitation.confirmedCritical;
                }
            }
            const result = await runCommand(command, input, {
                confirmedWrite,
                confirmedCritical,
            });
            // Phase M tranche 4 — budget de sortie : un gros résultat ne doit
            // pas noyer le contexte de l'IA. Troncature honnête (preview +
            // totalChars + hint), jamais de JSON cassé, jamais de mensonge.
            const budget = maxChars ?? DEFAULT_OUTPUT_BUDGET_CHARS;
            const serialized = JSON.stringify(result);
            if (serialized.length > budget) {
                const trimmed = {
                    ok: result.ok,
                    truncated: true,
                    totalChars: serialized.length,
                    preview: serialized.slice(0, budget),
                    hint: "Résultat tronqué (budget de sortie). Relancer avec un maxChars plus grand, ou affiner l'entrée de la commande (ids, filtres, une ressource à la fois).",
                };
                return { content: [{ type: "text", text: JSON.stringify(trimmed) }], isError: !result.ok };
            }
            return { content: [{ type: "text", text: serialized }], isError: !result.ok };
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
                    // Catalog completion : les 37 commandes ont toutes un
                    // contrôleur réel — plus aucune entrée catalog-only.
                    runnableThroughOperatorRun: true,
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
