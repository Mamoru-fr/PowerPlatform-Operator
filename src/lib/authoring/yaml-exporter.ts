import { stringify as stringifyYaml } from "yaml";
import { OperatorError } from "../core/errors.js";
import type { OperatorIR } from "../ir/model.js";

/** Les bricks qui peuvent porter le trigger d'un flow. */
const TRIGGER_BRICKS = new Set(["core.manualTrigger", "core.recurrenceTrigger"]);

/**
 * irToYaml — exporte un IR en YAML lisible (la contre-porte de parseFlowYaml).
 *
 * Le trigger est le nœud trigger-brick sans edge entrante de contrôle ; il
 * part dans la section `trigger:` (avec son id d'origine, pour que le
 * round-trip préserve les identifiants Power Automate comme `trigger:manual`).
 * Les enfants d'un conteneur (edges de contenance) sont imbriqués sous leur
 * parent dans la liste d'actions.
 */
export function irToYaml(ir: OperatorIR): string {
    const trigger = ir.nodes.find(
        (node) => TRIGGER_BRICKS.has(node.brick) && !ir.edges.some((edge) => edge.kind === "control" && edge.to === node.id),
    ) ?? ir.nodes.find((node) => TRIGGER_BRICKS.has(node.brick));

    if (!trigger) {
        throw new OperatorError("TRIGGER_COUNT", "TRIGGER_COUNT: aucun trigger trouvable dans l'IR exporté.");
    }

    // Les enfants directs d'un conteneur, indexés par parent.
    const childrenOf = new Map<string, string[]>();
    for (const edge of ir.edges) {
        if (edge.kind === "contains") {
            childrenOf.set(edge.from, [...(childrenOf.get(edge.from) ?? []), edge.to]);
        }
    }
    const contained = new Set([...childrenOf.values()].flat());

    const actionNode = (id: string): Record<string, unknown> | null => {
        const node = ir.nodes.find((n) => n.id === id);
        if (!node) return null;
        const entry: Record<string, unknown> = { id: node.id, brick: node.brick, config: node.config ?? {} };
        const children = childrenOf.get(node.id) ?? [];
        if (children.length > 0) {
            const nested = children.map(actionNode).filter(Boolean);
            if (nested.length > 0) entry.actions = nested;
        }
        return entry;
    };

    const topActions = ir.nodes
        .filter((node) => node.id !== trigger.id && !contained.has(node.id))
        .map((node) => actionNode(node.id))
        .filter(Boolean);

    const doc: Record<string, unknown> = {
        name: ir.metadata.name,
        trigger: { id: trigger.id, brick: trigger.brick, config: trigger.config ?? {} },
    };
    if (topActions.length > 0) {
        doc.actions = topActions;
    }
    return stringifyYaml(doc);
}
