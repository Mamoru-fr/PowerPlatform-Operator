import { getRequiredEnvironmentValue } from "../core/environment.js";
import { parseFlowId } from "../core/identifiers.js";
import type { IndexedNode } from "./model.js";

export type FlowCategory = "UNKNOWN" | "TEST";

/**
 * A10 — flow categories.
 * Only the configured disposable flow is TEST. Everything else remains
 * UNKNOWN and must be retained in impact analysis.
 */
export function createFlowClassifier(): (flowId: string) => FlowCategory {
  const testFlowId = parseFlowId(getRequiredEnvironmentValue("TEST_FLOW_ID"));
  return flowId => flowId.trim().toLowerCase() === testFlowId ? "TEST" : "UNKNOWN";
}

export function flowCategory(flowId: string): FlowCategory {
  return createFlowClassifier()(flowId);
}

export function classifyFlowNode(node: IndexedNode, classify: ReturnType<typeof createFlowClassifier>): IndexedNode {
  const prefix = node.type === "flow" ? "flow:" : node.type === "powerautomate.flow" ? "powerautomate.flow:" : undefined;
  if (!prefix) return node;
  const id = node.canonicalId.toLowerCase().startsWith(prefix) ? node.canonicalId : node.id;
  return { ...node, category: classify(id.slice(prefix.length)) };
}
