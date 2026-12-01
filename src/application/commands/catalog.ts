import { OperatorError } from "../../lib/core/errors.js";
import type { ApplicationCommand, CommandEffect } from "../command.js";

interface CatalogCommandDefinition {
    id: string;
    description: string;
    effect: CommandEffect;
}

function createCatalogCommand(
    definition: CatalogCommandDefinition,
): ApplicationCommand<void, never> {
    return {
        ...definition,
        help: {
            input: "catalog-only entry — no controller yet; run it via its dedicated CLI script (see `npm run` scripts) instead of operator_run.",
            catalogOnly: true,
        },
        async execute(): Promise<never> {
            throw new OperatorError(
                "CATALOG_ONLY_COMMAND",
                `Command '${definition.id}' is catalog-only. Existing CLI execution remains unchanged.`,
            );
        },
    };
}

const definitions: CatalogCommandDefinition[] = [
    // flow.list/inspect/graph: contrôleurs réels dans ../controllers/flows.ts
    // flow.plan: contrôleur réel dans ../controllers/flow-plan.ts
    // environment-variable.list/resolve: contrôleurs réels dans ../controllers/environment-variables.ts
    { id: "flow.apply", description: "Apply a planned flow mutation.", effect: "WRITE" },
    // flow.create: contrôleur réel dans ../controllers/flow-create.ts
    { id: "flow.rollback", description: "Rollback an applied flow mutation.", effect: "WRITE" },
    // solution.list/inspect/explore/context: contrôleurs réels dans ../controllers/solutions.ts
    // connection-reference.list/resolve: contrôleurs réels dans ../controllers/connection-references.ts
    // workspace.graph/index + impact.inspect: contrôleurs réels dans ../controllers/workspace.ts
// brick.list: real controller lives in ../controllers/bricks.ts
    // ir.import: contrôleur réel dans ../controllers/ir.ts
    // connector.inspect: contrôleur réel dans ../controllers/connectors.ts
    // compile.build/roundtrip: contrôleurs réels dans ../controllers/compile.ts
    { id: "compile.probe", description: "Temporarily probe compiler output and rollback.", effect: "WRITE" },
    { id: "integration.add", description: "Add one compiled action to a disposable live flow, verify read-back, then restore.", effect: "WRITE" },
    // snapshot.list/inspect/create/derive/import/diff/diff.raw: real controllers live in ../controllers/snapshots.ts
    { id: "snapshot.restore", description: "Restore a selected snapshot after creating a safety snapshot.", effect: "WRITE" },
];

export const catalogCommands = definitions.map(createCatalogCommand);