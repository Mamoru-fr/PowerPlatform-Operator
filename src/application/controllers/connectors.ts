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
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e" },
    },
    async execute(input): Promise<ConnectorInspectionReport> {
        const flowId = requireFlowId(input?.flowId);
        const flow = await getFlow(flowId);
        return inspectConnectors(flow.body.clientdata);
    },
};
