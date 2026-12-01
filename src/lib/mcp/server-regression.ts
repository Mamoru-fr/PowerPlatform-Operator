import { spawn } from "node:child_process";
import { resolve } from "node:path";

/**
 * M (Phase MCP) — filet anti-régression du serveur MCP, OFFLINE.
 * Le serveur est spawné comme le fera un vrai client MCP (stdio),
 * puis on lui parle JSON-RPC : initialize → tools/list → tools/call.
 * Les négatifs sont obligatoires : WRITE sans confirmation refusé,
 * commande inconnue refusée — tout en CommandResult (D9).
 */

interface JsonRpcResponse {
    jsonrpc: string;
    id: number;
    result?: unknown;
    error?: { message: string };
}

class McpTestClient {
    private readonly child: ReturnType<typeof spawn>;
    private buffer = "";
    private nextId = 1;
    private pending = new Map<number, (response: JsonRpcResponse) => void>();

    constructor(entryPath: string) {
        // spawn tsx (node seul ne peut pas exécuter du TypeScript)
        const tsxCli = resolve(import.meta.dirname, "../../../node_modules/tsx/dist/cli.mjs");
        this.child = spawn(process.execPath, [tsxCli, entryPath], {
            cwd: resolve(import.meta.dirname, "../../.."),
            stdio: ["pipe", "pipe", "pipe"],
        });
        const stdout = this.child.stdout;
        const stderr = this.child.stderr;
        if (!stdout || !stderr) {
            throw new Error("server streams are unavailable");
        }
        stdout.setEncoding("utf8");
        stdout.on("data", (chunk: string) => {
            this.buffer += chunk;
            let newline = this.buffer.indexOf("\n");
            while (newline >= 0) {
                const line = this.buffer.slice(0, newline).trim();
                this.buffer = this.buffer.slice(newline + 1);
                if (line.length > 0) {
                    const response = JSON.parse(line) as JsonRpcResponse;
                    const settle = this.pending.get(response.id);
                    if (settle) {
                        this.pending.delete(response.id);
                        settle(response);
                    }
                }
                newline = this.buffer.indexOf("\n");
            }
        });
        stderr.on("data", () => { /* logs serveur ignorés */ });
    }

    request(method: string, params: unknown): Promise<JsonRpcResponse> {
        const id = this.nextId++;
        return new Promise((settle, reject) => {
            this.pending.set(id, settle);
            const stdin = this.child.stdin;
            if (!stdin) {
                reject(new Error("server stdin is closed"));
                return;
            }
            stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n", (error) => {
                if (error) reject(error);
            });
            setTimeout(() => {
                if (this.pending.has(id)) {
                    this.pending.delete(id);
                    reject(new Error(`timeout on ${method} (id=${id})`));
                }
            }, 15_000);
        });
    }

    async notify(method: string, params: unknown): Promise<void> {
        const stdin = this.child.stdin;
        if (!stdin) {
            throw new Error("server stdin is closed");
        }
        stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    }

    async call(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
        const response = await this.request("tools/call", { name, arguments: args });
        const result = response.result as { isError?: boolean; content: Array<{ type: string; text: string }> } | undefined;
        if (!result || !Array.isArray(result.content)) {
            throw new Error(`tools/call ${name}: malformed result ${JSON.stringify(response)}`);
        }
        return { isError: result.isError === true, text: result.content.map((c) => c.text).join("") };
    }

    stop(): void {
        this.child.kill("SIGTERM");
    }
}

function assertEqual(name: string, actual: unknown, expected: unknown): void {
    const left = JSON.stringify(actual);
    const right = JSON.stringify(expected);
    if (left !== right) {
        throw new Error(`Assertion '${name}' failed. Expected '${right}', got '${left}'.`);
    }
    console.log(`PASS: ${name}`);
}

async function main(): Promise<void> {
    const entryPath = resolve(import.meta.dirname, "../../cli/mcp-cli.ts");
    const client = new McpTestClient(entryPath);
    try {
        // 1. initialize (handshake MCP)
        const init = await client.request("initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "operator-regression", version: "0.0.0" },
        });
        const serverInfo = (init.result as { serverInfo: { name: string } }).serverInfo;
        assertEqual("initialize.serverName", serverInfo.name, "power-operator");
        await client.notify("notifications/initialized", {});

        // 2. tools/list — les trois tools du pont
        const list = await client.request("tools/list", {});
        const tools = (list.result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name).sort();
        assertEqual("tools.list", tools, ["operator_help", "operator_list", "operator_run"]);

        // 3. operator_list — READ, offline, 37 commandes cataloguées (36 + operator.whoami)
        const listed = await client.call("operator_list", {});
        assertEqual("operator_list.isError", listed.isError, false);
        const listedResult = JSON.parse(listed.text) as { ok: boolean; data: Array<{ id: string }> };
        assertEqual("operator_list.ok", listedResult.ok, true);
        assertEqual("operator_list.count", listedResult.data.length, 37);
        assertEqual("operator_list.first", listedResult.data[0].id, "brick.list");

        // 3bis. operator_help — l'IA sait comment appeler AVANT d'appeler
        const helped = await client.call("operator_help", { command: "flow.plan" });
        assertEqual("operator_help.flow.plan.isError", helped.isError, false);
        const helpedResult = JSON.parse(helped.text) as { ok: boolean; data: { effect: string; runnableThroughOperatorRun: boolean; confirmation: string } };
        assertEqual("operator_help.flow.plan.effect", helpedResult.data.effect, "READ");
        assertEqual("operator_help.flow.plan.runnable", helpedResult.data.runnableThroughOperatorRun, true);
        assertEqual("operator_help.flow.plan.confirmation", helpedResult.data.confirmation, "none");

        // 3ter. operator_help — entrée catalog-only : honnêteté (README ne ment jamais)
        const helpedCatalog = await client.call("operator_help", { command: "flow.list" });
        const helpedCatalogResult = JSON.parse(helpedCatalog.text) as { ok: boolean; data: { runnableThroughOperatorRun: boolean } };
        assertEqual("operator_help.flow.list.runnable", helpedCatalogResult.data.runnableThroughOperatorRun, false);

        // 3quater. operator_help — commande inconnue : suggestion vers operator_list
        const helpedUnknown = await client.call("operator_help", { command: "nope.nope" });
        const helpedUnknownResult = JSON.parse(helpedUnknown.text) as { ok: boolean; code: string };
        assertEqual("operator_help.unknown.code", helpedUnknownResult.code, "COMMAND_NOT_FOUND");

        // 4. operator_run — commande locale READ (offline)
        const ran = await client.call("operator_run", { command: "brick.list" });
        assertEqual("operator_run.brick.list.isError", ran.isError, false);
        assertEqual("operator_run.brick.list.ok", (JSON.parse(ran.text) as { ok: boolean }).ok, true);

        // 5. NÉGATIF — WRITE sans confirmation : refusé par la policy, code catalogué
        const unconfirmed = await client.call("operator_run", { command: "flow.create" });
        assertEqual("operator_run.unconfirmed.isError", unconfirmed.isError, true);
        const unconfirmedResult = JSON.parse(unconfirmed.text) as { ok: boolean; code: string };
        assertEqual("operator_run.unconfirmed.code", unconfirmedResult.code, "WRITE_CONFIRMATION_REQUIRED");

        // 6. NÉGATIF — commande inconnue
        const unknown = await client.call("operator_run", { command: "nope.doesNotExist" });
        assertEqual("operator_run.unknown.isError", unknown.isError, true);
        const unknownResult = JSON.parse(unknown.text) as { ok: boolean; code: string };
        assertEqual("operator_run.unknown.code", unknownResult.code, "COMMAND_NOT_FOUND");
    } finally {
        client.stop();
    }
    console.log("MCP server regression PASSED.");
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
