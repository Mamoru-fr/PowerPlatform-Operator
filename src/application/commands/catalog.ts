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
        async execute(): Promise<never> {
            throw new Error(
                `Command '${definition.id}' is catalog-only. Existing CLI execution remains unchanged.`,
            );
        },
    };
}

const definitions: CatalogCommandDefinition[] = [
    { id: "flow.list", description: "List cloud flows.", effect: "READ" },
    { id: "flow.inspect", description: "Inspect one cloud flow.", effect: "READ" },
    { id: "flow.graph", description: "Build a flow graph.", effect: "READ" },
    { id: "flow.plan", description: "Create a local mutation plan.", effect: "READ" },
    { id: "environment-variable.list", description: "List Dataverse environment variable definitions and effective values.", effect: "READ" },
    { id: "environment-variable.resolve", description: "Resolve one Dataverse environment variable by schema name.", effect: "READ" },
    { id: "flow.apply", description: "Apply a planned flow mutation.", effect: "WRITE" },
    { id: "flow.rollback", description: "Rollback an applied flow mutation.", effect: "WRITE" },
    { id: "solution.list", description: "List solutions.", effect: "READ" },
    { id: "solution.inspect", description: "Inspect a solution.", effect: "READ" },
    { id: "solution.explore", description: "Explore solution components.", effect: "READ" },
    { id: "solution.context", description: "Build solution context.", effect: "READ" },
    { id: "ir.import", description: "Import a workflow to Operator IR.", effect: "READ" },
    { id: "ir.validate", description: "Validate Operator IR.", effect: "READ" },
    { id: "connector.inspect", description: "Inspect connector recognition.", effect: "READ" },
    { id: "connection-reference.list", description: "List environment or solution connection references.", effect: "READ" },
    { id: "connection-reference.resolve", description: "Resolve one connection reference for a connector.", effect: "READ" },
    { id: "workspace.graph", description: "Build a workspace graph.", effect: "READ" },
    { id: "workspace.index", description: "Build or refresh a solution workspace index.", effect: "READ" },
    { id: "impact.inspect", description: "Inspect inverse resource impact.", effect: "READ" },
    { id: "brick.list", description: "List Operator bricks.", effect: "READ" },
    { id: "compile.validate", description: "Validate compilable IR locally.", effect: "READ" },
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