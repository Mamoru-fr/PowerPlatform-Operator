import type { OperatorIR } from "../ir/model.js";

/**
 * planPushDiff — le diff AVANT le push (la leçon des composes perdus).
 *
 * Compare l'IR du flow live avec l'IR proposé, au niveau action :
 * ajoutées, supprimées, modifiées (même id, config ou brick différente).
 * Le push remplace TOUT le clientdata — ce diff est la seule protection
 * contre la perte silencieuse d'actions.
 */
export interface PlanActionEntry {
    id: string;
    brick: string;
}

export interface PlanChangedEntry extends PlanActionEntry {
    configBefore: Record<string, unknown>;
    configAfter: Record<string, unknown>;
}

export interface PushPlan {
    added: PlanActionEntry[];
    removed: PlanActionEntry[];
    changed: PlanChangedEntry[];
    unchanged: number;
    summary: string;
}

export function planPushDiff(liveIR: OperatorIR, proposedIR: OperatorIR): PushPlan {
    const liveNodes = new Map(liveIR.nodes.map((node) => [node.id, node]));
    const proposedNodes = new Map(proposedIR.nodes.map((node) => [node.id, node]));

    const added: PlanActionEntry[] = [];
    const removed: PlanActionEntry[] = [];
    const changed: PlanChangedEntry[] = [];
    let unchanged = 0;

    for (const [id, node] of proposedNodes) {
        const live = liveNodes.get(id);
        if (!live) {
            added.push({ id, brick: node.brick });
        } else if (live.brick !== node.brick || JSON.stringify(live.config ?? {}) !== JSON.stringify(node.config ?? {})) {
            changed.push({ id, brick: node.brick, configBefore: live.config ?? {}, configAfter: node.config ?? {} });
        } else {
            unchanged += 1;
        }
    }
    for (const [id, node] of liveNodes) {
        if (!proposedNodes.has(id)) {
            removed.push({ id, brick: node.brick });
        }
    }

    const parts: string[] = [];
    if (added.length > 0) parts.push(`${added.length} ajoutée(s)`);
    if (removed.length > 0) parts.push(`${removed.length} supprimée(s)`);
    if (changed.length > 0) parts.push(`${changed.length} modifiée(s)`);
    const summary = parts.length > 0
        ? `Ce push : ${parts.join(", ")}, ${unchanged} inchangée(s).`
        : `Ce push ne change rien (${unchanged} action(s) identiques).`;

    return { added, removed, changed, unchanged, summary };
}
