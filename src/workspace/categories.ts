export type FlowCategory = "BUSINESS" | "TEST";

/**
 * A10 — flow categories (cartographie Odyssée 6.3.2).
 * Deterministic, diffable catalogue: the disposable TEST flows are excluded
 * from business-impact analysis by default. Unknown flows are BUSINESS.
 */
const FLOW_CATEGORIES: Record<string, FlowCategory> = {
  "a96ba763-2cf7-7e31-cb44-026a8a01cb1e": "TEST",
};

export function flowCategory(flowId: string): FlowCategory {
  return FLOW_CATEGORIES[flowId.toLowerCase()] ?? "BUSINESS";
}
