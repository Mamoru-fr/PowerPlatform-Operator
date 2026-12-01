import { readFileSync } from "node:fs";
import { runCommand } from "../../application/run.js";
import { flowPlanCommand } from "../../application/controllers/flow-plan.js";
import type { FlowPlanInput, FlowPlanOutput } from "../../application/controllers/flow-plan.js";

function required(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing environment variable: ${name}`);
    }
    return value;
}

/**
 * Action CLI `flow plan-push` : le diff AVANT le push, zéro write.
 * Extraite de cli/index.ts pour être testée (main() s'exécute à l'import
 * du fichier CLI — ce module, lui, est importable sans effet de bord).
 * Retourne false si la commande n'est pas plan-push (le dispatch continue).
 */
export async function handlePlanPushCommand(command: string): Promise<boolean> {
    if (command !== "plan-push") {
        return false;
    }
    const flowId = required("FLOW_ID");
    const irFile = required("IR_FILE");
    const proposedIR = JSON.parse(readFileSync(irFile, "utf8")) as Parameters<typeof flowPlanCommand.execute>[0]["proposedIR"];
    const result = await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", { flowId, proposedIR });
    if (!result.ok) {
        console.error(JSON.stringify(result, null, 2));
        process.exitCode = 1;
        return true;
    }
    console.log(`=== PLAN DE PUSH — ${result.data.flowName} ===`);
    console.log(result.data.summary);
    for (const entry of result.data.added) console.log(`  + AJOUT       ${entry.id} [${entry.brick}]`);
    for (const entry of result.data.removed) console.log(`  - SUPPRESSION ${entry.id} [${entry.brick}]`);
    for (const entry of result.data.changed) console.log(`  ~ MODIF       ${entry.id} [${entry.brick}]`);
    for (const entry of result.data.moved) {
        console.log(`  > DEPLACEMENT ${entry.id} [${entry.brick}] ${entry.fromContainer ?? "(racine)"} -> ${entry.toContainer ?? "(racine)"}`);
    }
    console.log(`  = inchangées : ${result.data.unchanged}`);
    return true;
}
