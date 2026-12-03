import type { ApplicationCommand } from "./command.js";
import { brickListCommand } from "./controllers/bricks.js";
import { irValidateCommand, irImportCommand } from "./controllers/ir.js";
import { compileValidateCommand, compileBuildCommand, compileRoundtripCommand } from "./controllers/compile.js";
import { connectorInspectCommand } from "./controllers/connectors.js";
import { flowPlanCommand } from "./controllers/flow-plan.js";
import { flowCreateCommand } from "./controllers/flow-create.js";
import {
    flowGraphCommand,
    flowInspectCommand,
    flowListCommand,
} from "./controllers/flows.js";
import { flowApplyCommand, flowRollbackCommand } from "./controllers/flow-write.js";
import { compileProbeCommand } from "./controllers/compile-probe.js";
import { integrationAddCommand } from "./controllers/integration-add.js";
import {
    impactInspectCommand,
    workspaceGraphCommand,
    workspaceIndexCommand,
} from "./controllers/workspace.js";
import {
    solutionContextCommand,
    solutionComponentListCommand,
    solutionExploreCommand,
    solutionInspectCommand,
    solutionListCommand,
    solutionCreateCommand,
    solutionComponentAddCommand,
    solutionComponentRemoveCommand,
    solutionComponentPublishCommand,
    solutionPackCommand,
    solutionUnpackCommand,
    solutionVersionCommand,
    solutionExportCommand,
    solutionImportCommand,
    solutionImportStatusCommand,
} from "./controllers/solutions.js";
import {
    tableInspectCommand,
    tableListCommand,
    tableRowListCommand,
    tableRowGetCommand,
    tableRowCreateCommand,
    tableRowUpdateCommand,
    tableCreateCommand,
    tableColumnAddCommand,
} from "./controllers/tables.js";
import { powerPagesTreeCommand } from "./controllers/powerpages.js";
import { appInspectCommand, appListCommand } from "./controllers/apps.js";
import { webresourceInspectCommand, webresourceListCommand, webresourceUploadCommand } from "./controllers/webresources.js";
import {
    botListCommand,
    optionSetListCommand,
    roleListCommand,
    viewListCommand,
} from "./controllers/solution-assets.js";
import {
    environmentVariableListCommand,
    environmentVariableResolveCommand,
    environmentVariableValueSetCommand,
} from "./controllers/environment-variables.js";
import {
    connectionReferenceListCommand,
    connectionReferenceResolveCommand,
} from "./controllers/connection-references.js";
import { connectionListCommand } from "./controllers/connection-list.js";
import { whoamiCommand } from "./controllers/whoami.js";
import {
    snapshotCreateCommand,
    snapshotDeriveCommand,
    snapshotDiffCommand,
    snapshotDiffRawCommand,
    snapshotImportCommand,
    snapshotInspectCommand,
    snapshotListCommand,
    snapshotRestoreCommand,
} from "./controllers/snapshots.js";
import { CommandRegistry } from "./registry.js";

const realControllers: ApplicationCommand<unknown, unknown>[] = [
    brickListCommand,
    irValidateCommand,
    irImportCommand,
    compileValidateCommand,
    compileBuildCommand,
    compileRoundtripCommand,
    compileProbeCommand,
    integrationAddCommand,
    connectorInspectCommand,
    impactInspectCommand,
    workspaceGraphCommand,
    workspaceIndexCommand,
    flowPlanCommand,
    flowCreateCommand,
    flowApplyCommand,
    flowRollbackCommand,
    flowListCommand,
    flowInspectCommand,
    flowGraphCommand,
    solutionListCommand,
    solutionInspectCommand,
    solutionCreateCommand,
    solutionComponentAddCommand,
    solutionComponentRemoveCommand,
    solutionComponentPublishCommand,
    solutionPackCommand,
    solutionUnpackCommand,
    solutionVersionCommand,
    solutionExportCommand,
    solutionImportCommand,
    solutionImportStatusCommand,
    solutionExploreCommand,
    solutionContextCommand,
    solutionComponentListCommand,
    tableListCommand,
    tableInspectCommand,
    tableRowListCommand,
    tableRowGetCommand,
    tableRowCreateCommand,
    tableRowUpdateCommand,
    tableCreateCommand,
    tableColumnAddCommand,
    powerPagesTreeCommand,
    appListCommand,
    appInspectCommand,
    webresourceListCommand,
    webresourceInspectCommand,
    webresourceUploadCommand,
    viewListCommand,
    optionSetListCommand,
    roleListCommand,
    botListCommand,
    environmentVariableListCommand,
    environmentVariableResolveCommand,
    environmentVariableValueSetCommand,
    connectionReferenceListCommand,
    connectionReferenceResolveCommand,
    connectionListCommand,
    whoamiCommand,
    snapshotListCommand,
    snapshotInspectCommand,
    snapshotCreateCommand,
    snapshotDeriveCommand,
    snapshotImportCommand,
    snapshotDiffCommand,
    snapshotDiffRawCommand,
    snapshotRestoreCommand,
];

let registry: CommandRegistry | null = null;
export function getCommandRegistry(): CommandRegistry {
    if (!registry) {
        registry = new CommandRegistry();
        for (const controller of realControllers) {
            registry.register(controller);
        }
    }
    return registry;
}
