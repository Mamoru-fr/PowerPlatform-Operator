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
    { id: "flow.list", description: "List cloud flows.", effect: "READ" },
    { id: "flow.inspect", description: "Inspect one cloud flow.", effect: "READ" },
    { id: "flow.graph", description: "Build a flow graph.", effect: "READ" },
// flow.plan: contrôleur réel dans ../controllers/flow-plan.ts
    { id: "environment-variable.list", description: "List Dataverse environment variable definitions and effective values.", effect: "READ" },
    { id: "environment-variable.resolve", description: "Resolve one Dataverse environment variable by schema name.", effect: "READ" },
    { id: "flow.apply", description: "Apply a planned flow mutation.", effect: "WRITE" },
    // flow.create: contrôleur réel dans ../controllers/flow-create.ts
    { id: "flow.rollback", description: "Rollback an applied flow mutation.", effect: "WRITE" },
    { id: "solution.list", description: "List solutions.", effect: "READ" },
    { id: "solution.inspect", description: "Inspect a solution.", effect: "READ" },
    { id: "solution.explore", description: "Explore solution components.", effect: "READ" },
    { id: "solution.context", description: "Build solution context.", effect: "READ" },
    { id: "ir.import", description: "Import a workflow to Operator IR.", effect: "READ" },
    { id: "connector.inspect", description: "Inspect connector recognition.", effect: "READ" },
    { id: "connection-reference.list", description: "List environment or solution connection references.", effect: "READ" },
    { id: "connection-reference.resolve", description: "Resolve one connection reference for a connector.", effect: "READ" },
    { id: "workspace.graph", description: "Build a workspace graph.", effect: "READ" },
    { id: "workspace.index", description: "Build or refresh a solution workspace index.", effect: "READ" },
    { id: "impact.inspect", description: "Inspect inverse resource impact.", effect: "READ" },
// brick.list: real controller lives in ../controllers/bricks.ts
    { id: "compile.build", description: "Compile IR to local Power Automate artifacts.", effect: "READ" },
    { id: "compile.roundtrip", description: "Run local semantic compiler round-trip.", effect: "READ" },
    { id: "compile.probe", description: "Temporarily probe compiler output and rollback.", effect: "WRITE" },
    { id: "integration.add", description: "Add one compiled action to a disposable live flow, verify read-back, then restore.", effect: "WRITE" },
    { id: "snapshot.list", description: "List stored flow snapshots.", effect: "READ" },
    { id: "snapshot.inspect", description: "Inspect one stored flow snapshot.", effect: "READ" },
    { id: "snapshot.create", description: "Capture the current live flow definition.", effect: "READ" },
    { id: "snapshot.derive", description: "Create a local diagnostic variant from a snapshot.", effect: "READ" },
    { id: "snapshot.import", description: "Import local clientdata into the snapshot store.", effect: "READ" },
    { id: "snapshot.diff", description: "Compare two stored flow snapshots.", effect: "READ" },
    { id: "snapshot.diff.raw", description: "Compare raw clientdata for two snapshots.", effect: "READ" },
    { id: "snapshot.restore", description: "Restore a selected snapshot after creating a safety snapshot.", effect: "WRITE" },
];

export const catalogCommands = definitions.map(createCatalogCommand);