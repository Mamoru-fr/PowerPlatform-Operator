import { parseFlow } from "../flows/model.js";

/** Shape lâche d'une action/branche Power Automate (JSON libre du clientdata). */
type PALike = {
    type?: string;
    actions?: Record<string, PALike>;
    else?: { actions?: Record<string, PALike> };
    cases?: Record<string, PALike>;
    default?: { actions?: Record<string, PALike> };
    runAfter?: Record<string, unknown>;
};

export type GraphNode = {
    id: string;
    kind: "trigger" | "action";
    type: string;
    label: string;
    path: string;
    parentId: string | null;
    container: boolean;
    depth: number;
    terminal: boolean;
};

export type GraphEdge = {
    from: string;
    to: string;
    statuses: string[];
    kind: "trigger" | "runAfter" | "contains";
    branch?: string;
};

export type FlowGraph = {
    version: 2;
    nodes: GraphNode[];
    edges: GraphEdge[];
    roots: string[];
    terminals: string[];
    warnings: string[];
    stats: {
        triggers: number;
        actions: number;
        controlEdges: number;
        containmentEdges: number;
        maxDepth: number;
    };
};

const containerTypes = new Set(["If", "Switch", "Foreach", "Until", "Scope"]);

type ChildGroup = {
    segment: string;
    actions: Record<string, PALike>;
    branch: string;
};

function getChildGroups(action: PALike | undefined): ChildGroup[] {
    const groups: ChildGroup[] = [];
    if (action?.actions) {
        groups.push({ segment: "actions", actions: action.actions, branch: action?.type === "If" ? "true" : "body" });
    }
    if (action?.else?.actions) {
        groups.push({ segment: "else/actions", actions: action.else.actions, branch: "false" });
    }
    for (const [caseName, currentCase] of Object.entries(action?.cases ?? {})) {
        if (currentCase?.actions) {
            groups.push({ segment: `cases/${caseName}/actions`, actions: currentCase.actions, branch: `case:${caseName}` });
        }
    }
    if (action?.default?.actions) {
        groups.push({ segment: "default/actions", actions: action.default.actions, branch: "default" });
    }
    return groups;
}

function walkActions(
    actions: Record<string, PALike>,
    parentId: string | null,
    parentBranch: string | undefined,
    prefix: string,
    depth: number,
    nodes: GraphNode[],
    edges: GraphEdge[],
    warnings: string[],
) {
    const localIds = new Map(Object.keys(actions ?? {}).map(name => [name, `${prefix}/${name}`]));
    for (const [name, action] of Object.entries(actions ?? {})) {
        const id = localIds.get(name)!;
        nodes.push({ id, kind: "action", type: action?.type ?? "Unknown", label: name, path: id, parentId, container: containerTypes.has(action?.type ?? ""), depth, terminal: false });
        if (parentId) {
            edges.push({ from: parentId, to: id, statuses: [], kind: "contains", branch: parentBranch });
        }
        for (const [dependency, statuses] of Object.entries(action?.runAfter ?? {})) {
            const dependencyId = localIds.get(dependency);
            if (!dependencyId) {
                warnings.push(`Unresolved local runAfter '${dependency}' for '${id}'`);
                continue;
            }
            edges.push({ from: dependencyId, to: id, statuses: Array.isArray(statuses) ? statuses as string[] : [], kind: "runAfter" });
        }
        for (const childGroup of getChildGroups(action)) {
            walkActions(childGroup.actions, id, childGroup.branch, `${id}/${childGroup.segment}`, depth + 1, nodes, edges, warnings);
        }
    }
}

export function buildFlowGraph(clientdata: string): FlowGraph {
    const root = parseFlow(clientdata);
    const triggers = (root.properties.definition.triggers ?? {}) as Record<string, PALike>;
    const actions = (root.properties.definition.actions ?? {}) as Record<string, PALike>;
    const nodes: GraphNode[] = Object.entries(triggers).map(([name, trigger]) => ({
        id: `trigger:${name}`,
        kind: "trigger" as const,
        type: trigger?.type ?? "Unknown",
        label: name,
        path: `triggers/${name}`,
        parentId: null,
        container: true,
        depth: 0,
        terminal: false,
    }));
    const edges: GraphEdge[] = [];
    const warnings: string[] = [];
    walkActions(actions, null, undefined, "actions", 1, nodes, edges, warnings);
    const topLevelIds = new Map(Object.keys(actions).map(name => [name, `actions/${name}`]));
    for (const [name, action] of Object.entries(actions)) {
        const runAfter = action?.runAfter ?? {};
        if (Object.keys(runAfter).length !== 0) {
            continue;
        }
        for (const triggerName of Object.keys(triggers)) {
            edges.push({ from: `trigger:${triggerName}`, to: topLevelIds.get(name)!, statuses: ["Fired"], kind: "trigger" });
        }
    }
    const controlEdges = edges.filter(edge => edge.kind !== "contains");
    const outgoing = new Set(controlEdges.map(edge => edge.from));
    for (const node of nodes) {
        node.terminal = node.kind === "action" && !node.container && !outgoing.has(node.id);
    }
    const incoming = new Set(controlEdges.map(edge => edge.to));
    const roots = nodes.filter(node => node.parentId === null && !incoming.has(node.id)).map(node => node.id);
    const terminals = nodes.filter(node => node.terminal).map(node => node.id);
    return {
        version: 2,
        nodes,
        edges,
        roots,
        terminals,
        warnings: [...new Set(warnings)],
        stats: {
            triggers: Object.keys(triggers).length,
            actions: nodes.filter(node => node.kind === "action").length,
            controlEdges: controlEdges.length,
            containmentEdges: edges.filter(edge => edge.kind === "contains").length,
            maxDepth: Math.max(0, ...nodes.map(node => node.depth)),
        },
    };
}
