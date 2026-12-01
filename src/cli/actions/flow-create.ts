import { readFileSync } from "node:fs";
import { runCommand } from "../../application/run.js";
import { flowCreateCommand } from "../../application/controllers/flow-create.js";
import type { FlowCreateInput, FlowCreateOutput } from "../../application/controllers/flow-create.js";

function required(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing environment variable: ${name}`);
    }
    return value;
}

/**
 * Action CLI `flow create` : crée un flow cloud en brouillon depuis un IR.
 * CONFIRM_WRITE=YES obligatoire (D7 : auth à chaque exécution de toute façon).
 * Extraite de cli/index.ts pour être testée sans effet de bord.
 * Retourne false si la commande n'est pas create (le dispatch continue).
 */
export async function handleFlowCreateCommand(command: string): Promise<boolean> {
    if (command !== "create") {
        return false;
    }
    const irFile = required("IR_FILE");
    const ir = JSON.parse(readFileSync(irFile, "utf8")) as Parameters<typeof flowCreateCommand.execute>[0]["ir"];
    // Règle de nommage Alexis : sans FLOW_NAME, le nom vient de l'IR
    // (authoring : « [code solution] - [rôle] »). FLOW_NAME_MISSING si vide.
    const name = process.env.FLOW_NAME ?? ir.metadata?.name ?? "";
    const result = await runCommand<FlowCreateInput, FlowCreateOutput>("flow.create", { name, ir }, {
        confirmedWrite: process.env.CONFIRM_WRITE === "YES",
    });
    if (!result.ok) {
        console.error(JSON.stringify(result, null, 2));
        process.exitCode = 1;
        return true;
    }
    console.log(`=== FLOW CRÉÉ — ${result.data.flowName} ===`);
    console.log(`  id        : ${result.data.flowId}`);
    console.log(`  état      : statecode=${result.data.statecode} statuscode=${result.data.statuscode} (brouillon)`);
    console.log(`  clientdata: ${result.data.clientdataBytes} octets compilés`);
    return true;
}
