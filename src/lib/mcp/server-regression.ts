import { spawn } from "node:child_process";
import { resolve } from "node:path";

/**
 * M (Phase MCP) — filet anti-régression du serveur MCP, OFFLINE.
 * Le serveur est spawné comme le fera un vrai client MCP (stdio),
 * puis on lui parle JSON-RPC : initialize → tools/list → tools/call.
 * Les négatifs sont obligatoires : WRITE sans confirmation refusé
 * (elicitation déclinée → WRITE_CONFIRMATION_DENIED), commande inconnue
 * refusée — tout en CommandResult (D9).
 * Tranche 3 : auth déléguée D7 (OPERATOR_ACCESS_TOKEN → whoami sans popup)
 * et elicitation MCP (l'humain confirme, le client répond accept/decline).
 */

interface JsonRpcResponse {
    jsonrpc: string;
    id: number;
    result?: unknown;
    error?: { message: string };
}

type ElicitationAnswer = "accept" | "accept-false" | "decline";

function fakeJwt(claims: Record<string, unknown>): string {
    const encode = (value: object): string =>
        Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${encode({ alg: "none" })}.${encode(claims)}.signature`;
}

const DELEGATED_TOKEN = fakeJwt({
    upn: "test-user-1@example.com",
    name: "Example User",
    tid: "00000000-0000-4000-8000-000000000005",
    oid: "11111111-2222-3333-4444-555555555555",
    exp: Math.floor(Date.now() / 1000) + 3600,
});

class McpTestClient {
    private readonly child: ReturnType<typeof spawn>;
    private buffer = "";
    private nextId = 1;
    private pending = new Map<number, (response: JsonRpcResponse) => void>();
    private readonly elicitationScript: ElicitationAnswer[];

    constructor(entryPath: string, options: { env?: Record<string, string>; elicitation?: ElicitationAnswer[] } = {}) {
        this.elicitationScript = [...(options.elicitation ?? [])];
        // spawn tsx (node seul ne peut pas exécuter du TypeScript)
        const tsxCli = resolve(import.meta.dirname, "../../../node_modules/tsx/dist/cli.mjs");
        this.child = spawn(process.execPath, [tsxCli, entryPath], {
            cwd: resolve(import.meta.dirname, "../../.."),
            stdio: ["pipe", "pipe", "pipe"],
            env: { ...process.env, ...options.env },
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
                    this.handleMessage(JSON.parse(line) as JsonRpcResponse & { method?: string; params?: unknown });
                }
                newline = this.buffer.indexOf("\n");
            }
        });
        stderr.on("data", () => { /* logs serveur ignorés */ });
    }

    /** Répond aux requêtes serveur→client (elicitation/create) selon le script. */
    private handleMessage(message: JsonRpcResponse & { method?: string; params?: unknown }): void {
        if (typeof message.method === "string" && typeof message.id === "number") {
            const action = this.elicitationScript.shift() ?? "decline";
            this.child.stdin?.write(JSON.stringify({
                jsonrpc: "2.0",
                id: message.id,
                result: action === "decline"
                    ? { action }
                    : { action: "accept", content: { confirm: action === "accept", confirmCritical: action === "accept" } },
            }) + "\n");
            return;
        }
        const settle = this.pending.get(message.id);
        if (settle) {
            this.pending.delete(message.id);
            settle(message);
        }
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

async function handshake(client: McpTestClient): Promise<void> {
    const init = await client.request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: { elicitation: {} },
        clientInfo: { name: "operator-regression", version: "0.0.0" },
    });
    const serverInfo = (init.result as { serverInfo: { name: string } }).serverInfo;
    assertEqual("initialize.serverName", serverInfo.name, "power-operator");
    await client.notify("notifications/initialized", {});
}

async function main(): Promise<void> {
    const entryPath = resolve(import.meta.dirname, "../../cli/mcp-cli.ts");

    // ===== Client 1 — sans auth déléguée : catalogue, help, négatifs de policy =====
    const client = new McpTestClient(entryPath, { elicitation: ["decline"] });
    try {
        await handshake(client);

        // tools/list — les trois tools du pont
        const list = await client.request("tools/list", {});
        const tools = (list.result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name).sort();
        assertEqual("tools.list", tools, ["operator_help", "operator_list", "operator_run"]);

        // operator_list — READ, offline
        const listed = await client.call("operator_list", {});
        assertEqual("operator_list.isError", listed.isError, false);
        const listedResult = JSON.parse(listed.text) as { ok: boolean; data: Array<{ id: string }> };
        assertEqual("operator_list.ok", listedResult.ok, true);
        for (const id of ["solution.component.list", "table.list", "table.inspect"]) {
            assertEqual(`operator_list.${id}`, listedResult.data.some((command) => command.id === id), true);
        }
        assertEqual("operator_list.brick.list", listedResult.data.some((command) => command.id === "brick.list"), true);

        // operator_help — l'IA sait comment appeler AVANT d'appeler
        const helped = await client.call("operator_help", { command: "flow.plan" });
        assertEqual("operator_help.flow.plan.isError", helped.isError, false);
        const helpedResult = JSON.parse(helped.text) as { ok: boolean; data: { effect: string; runnableThroughOperatorRun: boolean; confirmation: string } };
        assertEqual("operator_help.flow.plan.effect", helpedResult.data.effect, "READ");
        assertEqual("operator_help.flow.plan.runnable", helpedResult.data.runnableThroughOperatorRun, true);
        assertEqual("operator_help.flow.plan.confirmation", helpedResult.data.confirmation, "none");

        // operator_help — flow.list est un contrôleur réel (catalog completion) :
        // les commandes sont appelables via operator_run.
        const helpedCatalog = await client.call("operator_help", { command: "flow.list" });
        const helpedCatalogResult = JSON.parse(helpedCatalog.text) as { ok: boolean; data: { runnableThroughOperatorRun: boolean } };
        assertEqual("operator_help.flow.list.runnable", helpedCatalogResult.data.runnableThroughOperatorRun, true);

        // operator_help — commande inconnue : suggestion vers operator_list
        const helpedUnknown = await client.call("operator_help", { command: "nope.nope" });
        const helpedUnknownResult = JSON.parse(helpedUnknown.text) as { ok: boolean; code: string };
        assertEqual("operator_help.unknown.code", helpedUnknownResult.code, "COMMAND_NOT_FOUND");

        // operator_run — commande locale READ (offline)
        const ran = await client.call("operator_run", { command: "brick.list" });
        assertEqual("operator_run.brick.list.isError", ran.isError, false);
        assertEqual("operator_run.brick.list.ok", (JSON.parse(ran.text) as { ok: boolean }).ok, true);

        // NÉGATIF — WRITE sans confirmation explicite : elicitation déclinée par l'humain
        const denied = await client.call("operator_run", { command: "flow.create" });
        assertEqual("operator_run.elicitation.declined.isError", denied.isError, true);
        const deniedResult = JSON.parse(denied.text) as { ok: boolean; code: string };
        assertEqual("operator_run.elicitation.declined.code", deniedResult.code, "WRITE_CONFIRMATION_DENIED");

        // NÉGATIF — commande inconnue
        const unknown = await client.call("operator_run", { command: "nope.doesNotExist" });
        assertEqual("operator_run.unknown.isError", unknown.isError, true);
        const unknownResult = JSON.parse(unknown.text) as { ok: boolean; code: string };
        assertEqual("operator_run.unknown.code", unknownResult.code, "COMMAND_NOT_FOUND");
    } finally {
        client.stop();
    }

    // ===== Client 3 — budget de sortie (le contexte de l'IA survit aux gros résultats) =====
    const budgeted = new McpTestClient(entryPath, {});
    try {
        await handshake(budgeted);

        // gros résultat + maxChars petit → tronqué, honnête, jamais de JSON cassé
        const big = await budgeted.call("operator_run", { command: "brick.list", maxChars: 500 });
        assertEqual("operator_run.budget.big.isError", big.isError, false);
        const bigResult = JSON.parse(big.text) as { ok: boolean; truncated: boolean; totalChars: number; preview: string; hint: string };
        assertEqual("operator_run.budget.big.truncated", bigResult.truncated, true);
        if (bigResult.totalChars <= 500) {
            throw new Error(`expected totalChars > 500, got ${bigResult.totalChars}`);
        }
        console.log(`PASS: operator_run.budget.big.totalChars (${bigResult.totalChars})`);
        assertEqual("operator_run.budget.big.previewBounded", bigResult.preview.length <= 500, true);
        assertEqual("operator_run.budget.big.hint", typeof bigResult.hint === "string" && bigResult.hint.length > 0, true);
        assertEqual("operator_run.budget.big.ok", bigResult.ok, true);

        // petit résultat sans maxChars → aucune troncature (comportement inchangé)
        const small = await budgeted.call("operator_run", { command: "brick.list" });
        const smallResult = JSON.parse(small.text) as { ok: boolean; truncated?: boolean };
        assertEqual("operator_run.budget.small.untouched", "truncated" in smallResult, false);
        assertEqual("operator_run.budget.small.ok", smallResult.ok, true);
    } finally {
        budgeted.stop();
    }

    // ===== Client 2 — auth déléguée D7 + elicitation acceptée =====
    const delegated = new McpTestClient(entryPath, {
        env: { OPERATOR_ACCESS_TOKEN: DELEGATED_TOKEN, DATAVERSE_URL: "https://example.crm.dynamics.com" },
        elicitation: ["accept"],
    });
    try {
        await handshake(delegated);

        // whoami SANS popup navigateur : le token vient du client (D7 délégué)
        const who = await delegated.call("operator_run", { command: "operator.whoami" });
        assertEqual("operator_run.whoami.isError", who.isError, false);
        const whoResult = JSON.parse(who.text) as { ok: boolean; data: { identifier: string } };
        assertEqual("operator_run.whoami.ok", whoResult.ok, true);
        assertEqual("operator_run.whoami.identifier", whoResult.data.identifier, "test-user-1@example.com");

        // WRITE confirmé PAR ELICITATION (l'humain accepte) : atteint les gates locales
        // (IR vide → rejet par le compilateur, aucun appel live — preuve que la
        // confirmation elicitation débloque la policy sans flag LLM)
        const accepted = await delegated.call("operator_run", {
            command: "flow.create",
            input: { name: "Example - elicitation test", ir: { version: 1, kind: "workflow", metadata: { sourceId: "x", name: "x" }, nodes: [], edges: [] } },
        });
        const acceptedResult = JSON.parse(accepted.text) as { ok: boolean; code: string };
        assertEqual("operator_run.elicitation.accepted.rejectedByCompiler", acceptedResult.ok, false);
        if (acceptedResult.code === "WRITE_CONFIRMATION_REQUIRED" || acceptedResult.code === "WRITE_CONFIRMATION_DENIED") {
            throw new Error(`elicitation accept should pass the policy stage, got '${acceptedResult.code}'`);
        }
        console.log("PASS: operator_run.elicitation.accepted.reachedLocalGates");
    } finally {
        delegated.stop();
    }

    const rejectedWrite = new McpTestClient(entryPath, { elicitation: ["accept-false"] });
    try {
        await handshake(rejectedWrite);
        const result = await rejectedWrite.call("operator_run", { command: "flow.create" });
        assertEqual("operator_run.elicitation.false.write", (JSON.parse(result.text) as { code: string }).code, "WRITE_CONFIRMATION_DENIED");
    } finally {
        rejectedWrite.stop();
    }

    const rejectedCritical = new McpTestClient(entryPath, { elicitation: ["accept", "accept-false"] });
    try {
        await handshake(rejectedCritical);
        const result = await rejectedCritical.call("operator_run", { command: "table.row.create" });
        assertEqual("operator_run.elicitation.false.critical", (JSON.parse(result.text) as { code: string }).code, "WRITE_CONFIRMATION_DENIED");
    } finally {
        rejectedCritical.stop();
    }

    console.log("MCP server regression PASSED.");
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
