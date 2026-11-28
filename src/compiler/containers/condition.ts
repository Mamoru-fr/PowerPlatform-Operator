export type ConditionBranch = "true" | "false";
export interface ConditionNode {
    id: string;
    brick: "control.condition" | "core.compose" | "core.manualTrigger";
    config: Record<string, unknown>;
}
export interface ConditionEdge {
    from: string;
    to: string;
    kind: "control" | "contains";
    branch?: ConditionBranch | string;
    statuses?: string[];
}
export interface ConditionDocument {
    version: 1;
    kind: "workflow";
    metadata: {
        sourceId: string;
        name: string;
    };
    nodes: ConditionNode[];
    edges: ConditionEdge[];
}
export interface ConditionIssue {
    code: string;
    message: string;
    nodeId?: string;
}
export interface ConditionValidation {
    valid: boolean;
    issues: ConditionIssue[];
}
interface PowerAutomateAction {
    type: string;
    inputs?: unknown;
    expression?: unknown;
    actions?: Record<string, PowerAutomateAction>;
    else?: {
        actions: Record<string, PowerAutomateAction>;
    };
    runAfter?: Record<string, string[]>;
}
export interface ConditionArtifact {
    trigger: PowerAutomateAction;
    actions: Record<string, PowerAutomateAction>;
}
function sanitize(value: string): string {
    return value.replace(/[^A-Za-z0-9_-]/g, "_");
}
function nodeById(document: ConditionDocument): Map<string, ConditionNode> {
    return new Map(document.nodes.map((node) => [node.id, node]));
}
function containmentEdges(document: ConditionDocument): ConditionEdge[] {
    return document.edges.filter((edge) => edge.kind === "contains");
}
function children(document: ConditionDocument, parentId: string, branch: ConditionBranch): ConditionNode[] {
    const nodes = nodeById(document);
    return containmentEdges(document)
        .filter((edge) => edge.from === parentId && edge.branch === branch)
        .map((edge) => nodes.get(edge.to))
        .filter((node): node is ConditionNode => Boolean(node));
}
function compileLeaf(node: ConditionNode): PowerAutomateAction {
    if (node.brick !== "core.compose") {
        throw new Error(`Unsupported nested brick '${node.brick}'.`);
    }
    return { type: "Compose", inputs: node.config.value };
}
function branchActions(document: ConditionDocument, conditionId: string, branch: ConditionBranch): Record<string, PowerAutomateAction> {
    const result: Record<string, PowerAutomateAction> = {};
    for (const node of children(document, conditionId, branch)) {
        result[sanitize(node.id)] = {
            ...compileLeaf(node),
            runAfter: {},
        };
    }
    return result;
}
export function validateConditionDocument(document: ConditionDocument): ConditionValidation {
    const issues: ConditionIssue[] = [];
    const ids = new Set(document.nodes.map((node) => node.id));
    const conditions = document.nodes.filter((node) => node.brick === "control.condition");
    if (conditions.length !== 1) {
        issues.push({
            code: "CONDITION_COUNT",
            message: `Expected exactly one condition; found ${conditions.length}.`,
        });
    }
    const parentByChild = new Map<string, string>();
    for (const edge of containmentEdges(document)) {
        if (!ids.has(edge.from) || !ids.has(edge.to)) {
            issues.push({
                code: "DANGLING_CONTAINMENT_EDGE",
                message: `Containment edge ${edge.from} -> ${edge.to} references a missing node.`,
            });
            continue;
        }
        if (edge.branch === undefined) {
            issues.push({
                code: "CONDITION_BRANCH_MISSING",
                nodeId: edge.to,
                message: `Condition child '${edge.to}' has no branch.`,
            });
        }
        else if (edge.branch !== "true" && edge.branch !== "false") {
            issues.push({
                code: "CONDITION_BRANCH_INVALID",
                nodeId: edge.to,
                message: `Condition child '${edge.to}' has invalid branch '${edge.branch}'.`,
            });
        }
        const existingParent = parentByChild.get(edge.to);
        if (existingParent && existingParent !== edge.from) {
            issues.push({
                code: "MULTIPLE_CONTAINER_PARENTS",
                nodeId: edge.to,
                message: `Node '${edge.to}' belongs to both '${existingParent}' and '${edge.from}'.`,
            });
        }
        parentByChild.set(edge.to, edge.from);
    }
    for (const condition of conditions) {
        if (!("expression" in condition.config)) {
            issues.push({
                code: "CONDITION_EXPRESSION_MISSING",
                nodeId: condition.id,
                message: `Condition '${condition.id}' requires config.expression.`,
            });
        }
    }
    return { valid: issues.length === 0, issues };
}
export function buildConditionArtifact(document: ConditionDocument): ConditionArtifact {
    const validation = validateConditionDocument(document);
    if (!validation.valid) {
        throw new Error(validation.issues.map((issue) => `${issue.code}: ${issue.message}`).join("\n"));
    }
    const trigger = document.nodes.find((node) => node.brick === "core.manualTrigger");
    const condition = document.nodes.find((node) => node.brick === "control.condition");
    if (!trigger || !condition) {
        throw new Error("Manual trigger or condition missing after validation.");
    }
    return {
        trigger: {
            type: "Request",
            inputs: { schema: { type: "object", properties: {} } },
        },
        actions: {
            [sanitize(condition.id)]: {
                type: "If",
                expression: condition.config.expression,
                actions: branchActions(document, condition.id, "true"),
                else: {
                    actions: branchActions(document, condition.id, "false"),
                },
                runAfter: {},
            },
        },
    };
}
export function reconstructConditionDocument(artifact: ConditionArtifact, source: ConditionDocument): ConditionDocument {
    const conditionEntry = Object.entries(artifact.actions).find(([, action]) => action.type === "If");
    if (!conditionEntry) {
        throw new Error("Compiled artifact contains no If action.");
    }
    const [conditionId, action] = conditionEntry;
    const nodes: ConditionNode[] = [
        { id: "trigger", brick: "core.manualTrigger", config: {} },
        {
            id: conditionId,
            brick: "control.condition",
            config: { expression: action.expression },
        },
    ];
    const edges: ConditionEdge[] = [
        { from: "trigger", to: conditionId, kind: "control", statuses: ["Fired"] },
    ];
    for (const [id, child] of Object.entries(action.actions ?? {})) {
        nodes.push({ id, brick: "core.compose", config: { value: child.inputs } });
        edges.push({ from: conditionId, to: id, kind: "contains", branch: "true" });
    }
    for (const [id, child] of Object.entries(action.else?.actions ?? {})) {
        nodes.push({ id, brick: "core.compose", config: { value: child.inputs } });
        edges.push({ from: conditionId, to: id, kind: "contains", branch: "false" });
    }
    return {
        version: 1,
        kind: "workflow",
        metadata: source.metadata,
        nodes,
        edges,
    };
}
function projection(document: ConditionDocument): unknown {
    return {
        nodes: [...document.nodes]
            .map((node) => ({ id: sanitize(node.id), brick: node.brick, config: node.config }))
            .sort((a, b) => a.id.localeCompare(b.id)),
        contains: document.edges
            .filter((edge) => edge.kind === "contains")
            .map((edge) => ({ from: sanitize(edge.from), to: sanitize(edge.to), branch: edge.branch }))
            .sort((a, b) => `${a.from}/${a.to}`.localeCompare(`${b.from}/${b.to}`)),
    };
}
export function roundtripConditionDocument(document: ConditionDocument) {
    const artifact = buildConditionArtifact(document);
    const reconstructed = reconstructConditionDocument(artifact, document);
    const equivalent = JSON.stringify(projection(document)) ===
        JSON.stringify(projection(reconstructed));
    return {
        equivalent,
        source: projection(document),
        reconstructed: projection(reconstructed),
        artifact,
    };
}