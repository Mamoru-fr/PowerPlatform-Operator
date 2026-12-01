import { parse as parseYaml } from "yaml";
import { OperatorError } from "../core/errors.js";
import { bricks } from "../bricks/sdk.js";
import type { OperatorIR } from "../ir/model.js";

/** Spec YAML lisible d'un flow — la source de vérité de l'authoring (décision D3). */
export interface FlowYamlSpec {
    name?: string;
    /** Code métier de la solution (ex : « 224590 » pour Odyssée) — préfixe du nom par défaut. */
    solutionCode?: string;
    /** Rôle du flow — sert au nom par défaut : « [code solution] - [rôle] ». */
    role?: string;
    /**
     * Connexions : nom de référence API -> référence de connexion de solution
     * (logical name, ex : agl_sharedcommondataserviceforapps_cdf1f).
     * Voir `npm run connection:list` pour les références disponibles.
     */
    connections?: Record<string, string>;
    trigger: { id?: string; brick: string; config?: Record<string, unknown> };
    actions?: FlowYamlAction[];
}

export interface FlowYamlAction {
    id?: string;
    brick: string;
    /** Libellé explicite — prioritaire sur la règle de nommage. */
    label?: string;
    /** Rôle de l'action — label par défaut : « [Nom de la brique] - [rôle] ». */
    role?: string;
    config?: Record<string, unknown>;
    /** Enfants d'un conteneur simple (foreach, scope...) — branch "body". */
    actions?: FlowYamlAction[];
    /** Enfants par branche nommée (condition : true/false). */
    branches?: FlowYamlBranch[];
}

export interface FlowYamlBranch {
    name: string;
    actions: FlowYamlAction[];
}

/** Nom de flow par défaut (règle Alexis) : « [code] - [rôle] », sinon fallback lisible. */
function defaultFlowName(spec: FlowYamlSpec): string {
    if (spec.role) {
        return spec.solutionCode ? `${spec.solutionCode} - ${spec.role}` : spec.role;
    }
    return "Operator - Nouveau flow";
}

/** Label d'action par défaut : « [Nom de la brique] - [rôle] », sinon l'id. */
function defaultActionLabel(action: FlowYamlAction): string {
    if (action.role) {
        const brickLabel = bricks.find((brick) => brick.id === action.brick)?.label ?? action.brick;
        return `${brickLabel} - ${action.role}`;
    }
    return action.id ?? action.brick;
}

/**
 * parseFlowYaml — transforme un YAML lisible en IR valide.
 *
 * Le trigger devient le premier nœud (id préservé si fourni — ex.
 * « trigger:manual ») ; les actions sont chaînées en edges de contrôle ; les
 * actions imbriquées sous un conteneur deviennent des enfants : le premier
 * enfant est contenu par le parent (edge de contenance, branch "body"), les
 * suivants sont chaînés entre eux. Lève une OperatorError cataloguée (D6) si
 * une brick est inconnue ou si le trigger manque.
 */
export function parseFlowYaml(yamlText: string): OperatorIR {
    const spec = parseYaml(yamlText) as FlowYamlSpec | null;
    if (!spec || typeof spec !== "object" || !spec.trigger?.brick) {
        throw new OperatorError("TRIGGER_COUNT", "TRIGGER_COUNT: le flow doit déclarer exactement un trigger (section trigger:).");
    }
    if (!bricks.some((brick) => brick.id === spec.trigger.brick)) {
        throw new OperatorError("UNSUPPORTED_BRICK", `UNSUPPORTED_BRICK: la brick trigger '${spec.trigger.brick}' n'est pas au registre.`);
    }

    const nodes: OperatorIR["nodes"] = [];
    const edges: OperatorIR["edges"] = [];

    // 1. Le trigger : premier nœud de l'IR, toujours.
    const triggerId = spec.trigger.id ?? "trigger";
    nodes.push({
        id: triggerId,
        brick: spec.trigger.brick,
        label: "Trigger",
        support: "native",
        risk: "LOW",
        config: spec.trigger.config ?? {},
    });

    // 2. Les actions : chaînage linéaire en edges de contrôle. L'edge sortant
    //    du trigger porte ["Fired"] (convention de l'importer).
    let previousId = triggerId;
    for (const action of spec.actions ?? []) {
        const actionId = addNode(action, nodes, edges);
        edges.push({ from: previousId, to: actionId, kind: "control", statuses: previousId === triggerId ? ["Fired"] : ["Succeeded"] });
        previousId = actionId;
    }

    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: slugify(spec.name ?? defaultFlowName(spec)), name: spec.name ?? defaultFlowName(spec) },
        connections: spec.connections && Object.keys(spec.connections).length > 0 ? spec.connections : undefined,
        nodes,
        edges,
        warnings: [],
        risk: "LOW",
    };
}

/** Ajoute un nœud d'action et, récursivement, ses sous-actions (enfants). */
function addNode(action: FlowYamlAction, nodes: OperatorIR["nodes"], edges: OperatorIR["edges"]): string {
    if (!bricks.some((brick) => brick.id === action.brick)) {
        throw new OperatorError("UNSUPPORTED_BRICK", `UNSUPPORTED_BRICK: la brick '${action.brick}' n'est pas au registre.`);
    }
    const actionId = action.id ?? `action-${nodes.length}`;
    nodes.push({
        id: actionId,
        brick: action.brick,
        label: action.label ?? defaultActionLabel(action),
        support: "native",
        risk: "LOW",
        config: action.config ?? {},
    });
    // Sous-actions : convention de l'importer — CHAQUE enfant est contenu par
    // le parent (edge de contenance), et les enfants consécutifs sont chaînés
    // entre eux (edges de contrôle Succeeded, l'ordre de la liste YAML étant
    // l'ordre d'exécution).
    let previousChildId: string | null = null;
    for (const child of action.actions ?? []) {
        const childId = addNode(child, nodes, edges);
        edges.push({ from: actionId, to: childId, kind: "contains", statuses: [], branch: "body" });
        if (previousChildId !== null) {
            edges.push({ from: previousChildId, to: childId, kind: "control", statuses: ["Succeeded"] });
        }
        previousChildId = childId;
    }
    // Branches nommées (condition true/false) : chaque branche a ses enfants.
    for (const branch of action.branches ?? []) {
        previousChildId = null;
        for (const child of branch.actions) {
            const childId = addNode(child, nodes, edges);
            edges.push({ from: actionId, to: childId, kind: "contains", statuses: [], branch: String(branch.name) });
            if (previousChildId !== null) {
                edges.push({ from: previousChildId, to: childId, kind: "control", statuses: ["Succeeded"] });
            }
            previousChildId = childId;
        }
    }
    return actionId;
}

function slugify(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
