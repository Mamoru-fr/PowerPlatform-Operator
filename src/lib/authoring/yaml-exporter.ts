import { stringify as stringifyYaml } from "yaml";
import type { OperatorIR } from "../ir/model.js";

/**
 * irToYaml — exporte un IR en YAML lisible (la contre-porte de parseFlowYaml).
 *
 * C'est la porte de sortie de l'authoring : un flow existant (pull, inspect)
 * peut être relu, versionné et comparé en diff Git lisible.
 */
export function irToYaml(ir: OperatorIR): string {
    const trigger = ir.nodes.find((node) => node.id === "trigger");
    const actions = ir.nodes.filter((node) => node.id !== "trigger");

    const doc: Record<string, unknown> = {
        name: ir.metadata.name,
        trigger: trigger
            ? { brick: trigger.brick, config: trigger.config ?? {} }
            : { brick: "core.manualTrigger", config: {} },
    };
    if (actions.length > 0) {
        doc.actions = actions.map((action) => ({
            id: action.id,
            brick: action.brick,
            config: action.config ?? {},
        }));
    }
    return stringifyYaml(doc);
}
