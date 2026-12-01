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

export interface PlanMoveEntry extends PlanActionEntry {
    fromContainer: string | null;
    toContainer: string | null;
}

export interface PushPlan {
    added: PlanActionEntry[];
    removed: PlanActionEntry[];
    changed: PlanChangedEntry[];
    moved: PlanMoveEntry[];
    unchanged: number;
    summary: string;
}

/**
 * Clés d'enrichissement posées par l'importer (projection du flow live)
 * mais absentes d'un IR d'authoring. Elles décrivent la projection, pas
 * la sémantique du flow : les retirer évite les faux "modifiée(s)".
 */
const ENRICHMENT_KEYS = ["powerAutomateType", "parentId", "container"] as const;

function normalizeConfig(config: Record<string, unknown> | undefined): Record<string, unknown> {
    const normalized: Record<string, unknown> = { ...config };
    for (const key of ENRICHMENT_KEYS) {
        delete normalized[key];
    }
    return normalized;
}

/** Conteneur d'un noeud : l'arête contains qui le porte (avec sa branche éventuelle). */
function containerOf(ir: OperatorIR, nodeId: string): string | null {
    const edge = ir.edges.find((e) => e.kind === "contains" && e.to === nodeId);
    if (!edge) return null;
    return edge.branch ? `${edge.from}#${edge.branch}` : edge.from;
}

export function planPushDiff(liveIR: OperatorIR, proposedIR: OperatorIR): PushPlan {
    const liveNodes = new Map(liveIR.nodes.map((node) => [node.id, node]));
    const proposedNodes = new Map(proposedIR.nodes.map((node) => [node.id, node]));

    const added: PlanActionEntry[] = [];
    const removed: PlanActionEntry[] = [];
    const changed: PlanChangedEntry[] = [];
    const moved: PlanMoveEntry[] = [];
    let unchanged = 0;

    for (const [id, node] of proposedNodes) {
        const live = liveNodes.get(id);
        if (!live) {
            added.push({ id, brick: node.brick });
        } else {
            const fromContainer = containerOf(liveIR, id);
            const toContainer = containerOf(proposedIR, id);
            if (fromContainer !== toContainer) {
                moved.push({ id, brick: node.brick, fromContainer, toContainer });
            }
            const liveConfig = normalizeConfig(live.config);
            const proposedConfig = normalizeConfig(node.config);
            if (live.brick !== node.brick || JSON.stringify(liveConfig) !== JSON.stringify(proposedConfig)) {
                changed.push({ id, brick: node.brick, configBefore: liveConfig, configAfter: proposedConfig });
            } else if (fromContainer === toContainer) {
                unchanged += 1;
            }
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
    if (moved.length > 0) parts.push(`${moved.length} déplacée(s)`);
    const summary = parts.length > 0
        ? `Ce push : ${parts.join(", ")}, ${unchanged} inchangée(s).`
        : `Ce push ne change rien (${unchanged} action(s) identiques).`;

    return { added, removed, changed, moved, unchanged, summary };
}
