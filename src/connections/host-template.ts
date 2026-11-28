import { OperatorError } from "../core/errors.js";
import { getFlow } from "../flows/repository.js";
import { getOpenApiConnectionInputs, } from "../power-automate/guards.js";
import type { PowerAutomateHost } from "../power-automate/model.js";
import { indexFlowSource } from "../power-automate/source-index.js";
export interface OpenApiHostTemplate {
    operationId: string;
    host: PowerAutomateHost;
    matchedNodes: number;
}
function cloneHost(host: PowerAutomateHost): PowerAutomateHost {
    return JSON.parse(JSON.stringify(host)) as PowerAutomateHost;
}
export async function resolveOpenApiHostTemplate(flowId: string, operationId: string): Promise<OpenApiHostTemplate> {
    const live = await getFlow(flowId);
    const index = indexFlowSource(live.body.clientdata);
    const hosts: PowerAutomateHost[] = [];
    for (const node of index.map.values()) {
        const inputs = getOpenApiConnectionInputs(node.value);
        if (!inputs)
            continue;
        if (inputs.host.operationId === operationId) {
            hosts.push(cloneHost(inputs.host));
        }
    }
    if (hosts.length === 0) {
        throw new OperatorError("OPENAPI_HOST_TEMPLATE_NOT_FOUND", `No donor OpenAPI host found for operation '${operationId}'.`);
    }
    const serialized = new Set(hosts.map((host) => JSON.stringify(host)));
    if (serialized.size !== 1) {
        throw new OperatorError("OPENAPI_HOST_TEMPLATE_AMBIGUOUS", `Donor operation '${operationId}' uses ${serialized.size} distinct host templates.`);
    }
    return {
        operationId,
        host: hosts[0],
        matchedNodes: hosts.length,
    };
}