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

/** Nom court d'une action : dernier segment du chemin (le nom Power Automate). */
function shortName(id: string): string {
    return id.split("/").pop() ?? id;
}

/**
 * Réconciliation des schémas d'ids : le canonique est hiérarchique
 * (l'importer, comme Power Automate : `actions/Foreach/actions/Enfant`).
 * Un IR d'authoring écrit de zéro peut utiliser des ids plats — on les
 * renomme vers l'id canonique du live quand le nom court est unique des
 * deux côtés. Ambiguïté = pas de réconciliation (ajout/suppression visibles,
 * jamais de supposition silencieuse).
 */
function reconcileProposedIds(liveIR: OperatorIR, proposedIR: OperatorIR): OperatorIR {
    const liveIds = new Set(liveIR.nodes.map((node) => node.id));
    const claimedLiveIds = new Set(liveIR.nodes.map((node) => node.id).filter((id) => proposedIR.nodes.some((n) => n.id === id)));
    const liveByShort = new Map<string, string[]>();
    for (const node of liveIR.nodes) {
        const short = shortName(node.id);
        liveByShort.set(short, [...(liveByShort.get(short) ?? []), node.id]);
    }
    const proposedByShort = new Map<string, number>();
    for (const node of proposedIR.nodes) {
        const short = shortName(node.id);
        proposedByShort.set(short, (proposedByShort.get(short) ?? 0) + 1);
    }
    const rename = new Map<string, string>();
    for (const node of proposedIR.nodes) {
        if (liveIds.has(node.id)) continue;
        const short = shortName(node.id);
        const liveCandidates = liveByShort.get(short);
        if (
            liveCandidates?.length === 1 &&
            (proposedByShort.get(short) ?? 0) === 1 &&
            !claimedLiveIds.has(liveCandidates[0])
        ) {
            rename.set(node.id, liveCandidates[0]);
            claimedLiveIds.add(liveCandidates[0]);
        }
    }
    if (rename.size === 0) return proposedIR;
    const renameId = (id: string): string => rename.get(id) ?? id;
    return {
        ...proposedIR,
        nodes: proposedIR.nodes.map((node) => rename.has(node.id) ? { ...node, id: renameId(node.id) } : node),
        edges: proposedIR.edges.map((edge) => ({ ...edge, from: renameId(edge.from), to: renameId(edge.to) })),
    };
}

export function planPushDiff(liveIR: OperatorIR, proposedIR: OperatorIR): PushPlan {
    const proposed = reconcileProposedIds(liveIR, proposedIR);
    const liveNodes = new Map(liveIR.nodes.map((node) => [node.id, node]));
    const proposedNodes = new Map(proposed.nodes.map((node) => [node.id, node]));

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
            const toContainer = containerOf(proposed, id);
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
