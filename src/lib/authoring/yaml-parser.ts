import { parse as parseYaml } from "yaml";
import { OperatorError } from "../core/errors.js";
import { bricks } from "../bricks/sdk.js";
import type { OperatorIR } from "../ir/model.js";

/** Spec YAML lisible d'un flow — la source de vérité de l'authoring (décision D3). */
export interface FlowYamlSpec {
    name: string;
    trigger: { brick: string; config?: Record<string, unknown> };
    actions?: FlowYamlAction[];
}

export interface FlowYamlAction {
    id?: string;
    brick: string;
    config?: Record<string, unknown>;
    actions?: FlowYamlAction[];
}

/**
 * parseFlowYaml — transforme un YAML lisible en IR valide.
 *
 * Le trigger devient le premier nœud ; les actions sont chaînées en edges de
 * contrôle ; les actions imbriquées sous un conteneur deviennent des nœuds
 * enfants reliés par des edges de contenance. Lève une OperatorError
 * cataloguée (D6) si une brick est inconnue ou si le trigger manque.
 */
export function parseFlowYaml(yamlText: string): OperatorIR {
    const spec = parseYaml(yamlText) as FlowYamlSpec | null;
    if (!spec || typeof spec !== "object" || !spec.trigger?.brick) {
        throw new OperatorError("TRIGGER_COUNT", "TRIGGER_COUNT: le flow doit déclarer exactement un trigger (section trigger:).");
    }

    const nodes: OperatorIR["nodes"] = [];
    const edges: OperatorIR["edges"] = [];

    // 1. Le trigger : premier nœud de l'IR, toujours.
    nodes.push({
        id: "trigger",
        brick: spec.trigger.brick,
        label: "Trigger",
        support: "native",
        risk: "LOW",
        config: spec.trigger.config ?? {},
    });

    // 2. Les actions : chaînage linéaire en edges de contrôle, imbrication
    //    récursive en edges de contenance.
    let previousId = "trigger";
    for (const action of spec.actions ?? []) {
        const actionId = addNode(action, nodes, edges);
        edges.push({ from: previousId, to: actionId, kind: "control" });
        previousId = actionId;
    }

    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: slugify(spec.name ?? "sans-nom"), name: spec.name ?? "sans-nom" },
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
        label: action.id ?? "",
        support: "native",
        risk: "LOW",
        config: action.config ?? {},
    });
    // Sous-actions : le premier enfant est contenu par le parent (edge de
    // contenance), les suivants sont chaînés entre eux (edges de contrôle).
    let previousChildId: string | null = null;
    for (const child of action.actions ?? []) {
        const childId = addNode(child, nodes, edges);
        if (previousChildId === null) {
            edges.push({ from: actionId, to: childId, kind: "contains" });
        } else {
            edges.push({ from: previousChildId, to: childId, kind: "control" });
        }
        previousChildId = childId;
    }
    return actionId;
}

function slugify(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
