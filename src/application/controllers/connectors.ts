import type { ApplicationCommand } from "../command.js";
import { getFlow } from "../../lib/flows/repository.js";
import { inspectConnectors } from "../../lib/connectors/inspect.js";
import type { ConnectorInspectionReport } from "../../lib/connectors/inspect.js";
import { requireFlowId } from "./flows.js";

export const connectorInspectCommand: ApplicationCommand<{ flowId: string }, ConnectorInspectionReport> = {
    id: "connector.inspect",
    description: "Inspect connector recognition.",
    effect: "READ",
    help: {
        input: "{ flowId: string } — reads the live flow and returns, for every OpenAPI connector action, the recognized brick and its configuration.",
        example: { flowId: "00000000-0000-4000-8000-000000000001" },
    },
    async execute(input): Promise<ConnectorInspectionReport> {
        const flowId = requireFlowId(input?.flowId);
        const flow = await getFlow(flowId);
        return inspectConnectors(flow.body.clientdata);
    },
};
