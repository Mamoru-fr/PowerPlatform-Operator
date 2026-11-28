import { compareSemanticIR, projectIR } from "../compiler/roundtrip.js";
import { importFlowToIR } from "../ir/importer.js";
import type {
    SnapshotDiff,
    SnapshotManifest,
    SnapshotSemanticSummary,
} from "./model.js";

export type StructuralChangeOperation = "added" | "removed" | "changed";

export interface StructuralChange {
    path: string;
    operation: StructuralChangeOperation;
    from?: unknown;
    to?: unknown;
}

export interface SnapshotNodeChange {
    id: string;
    brick: string;
    configChanges: StructuralChange[];
}

export interface RawSnapshotDiff {
    fromSnapshotId: string;
    toSnapshotId: string;
    changes: StructuralChange[];
    changeCount: number;
}

export interface DetailedSnapshotDiff extends SnapshotDiff {
    nodeChanges: SnapshotNodeChange[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pathForProperty(parent: string, property: string): string {
    return parent ? `${parent}.${property}` : property;
}

function pathForIndex(parent: string, index: number): string {
    return `${parent}[${index}]`;
}

export function structuralDiff(
    from: unknown,
    to: unknown,
    path = "",
): StructuralChange[] {
    if (Object.is(from, to)) {
        return [];
    }

    if (Array.isArray(from) && Array.isArray(to)) {
        const changes: StructuralChange[] = [];
        const length = Math.max(from.length, to.length);

        for (let index = 0; index < length; index += 1) {
            const itemPath = pathForIndex(path, index);

            if (index >= from.length) {
                changes.push({
                    path: itemPath,
                    operation: "added",
                    to: to[index],
                });
                continue;
            }

            if (index >= to.length) {
                changes.push({
                    path: itemPath,
                    operation: "removed",
                    from: from[index],
                });
                continue;
            }

            changes.push(...structuralDiff(from[index], to[index], itemPath));
        }

        return changes;
    }

    if (isRecord(from) && isRecord(to)) {
        const properties = new Set([
            ...Object.keys(from),
            ...Object.keys(to),
        ]);
        const changes: StructuralChange[] = [];

        for (const property of [...properties].sort()) {
            const propertyPath = pathForProperty(path, property);
            const fromHasProperty = Object.hasOwn(from, property);
            const toHasProperty = Object.hasOwn(to, property);

            if (!fromHasProperty) {
                changes.push({
                    path: propertyPath,
                    operation: "added",
                    to: to[property],
                });
                continue;
            }

            if (!toHasProperty) {
                changes.push({
                    path: propertyPath,
                    operation: "removed",
                    from: from[property],
                });
                continue;
            }

            changes.push(...structuralDiff(
                from[property],
                to[property],
                propertyPath,
            ));
        }

        return changes;
    }

    return [{
        path,
        operation: "changed",
        from,
        to,
    }];
}

export function summarizeClientdata(
    flowId: string,
    flowName: string,
    clientdata: string,
): SnapshotSemanticSummary {
    const ir = importFlowToIR(flowId, flowName, clientdata);
    const byBrick: Record<string, number> = {};

    for (const node of ir.nodes) {
        byBrick[node.brick] = (byBrick[node.brick] ?? 0) + 1;
    }

    return {
        nodes: ir.nodes.length,
        controlEdges: ir.edges.filter((edge) => edge.kind === "control").length,
        containmentEdges: ir.edges.filter((edge) => edge.kind === "contains").length,
        byBrick,
        actions: ir.nodes
            .filter((node) =>
                node.brick !== "core.manualTrigger" &&
                !node.brick.endsWith("Trigger"),
            )
            .map((node) => ({
                id: node.id.split("/").at(-1) ?? node.id,
                brick: node.brick,
            }))
            .sort((left, right) => left.id.localeCompare(right.id)),
    };
}

function describeChanges(
    diff: Pick<SnapshotDiff, "added" | "removed" | "changed">,
): string {
    const parts: string[] = [];

    if (diff.added.length > 0) {
        parts.push(
            `+${diff.added.length} action(s): ${diff.added.map((item) => item.id).join(", ")}`,
        );
    }

    if (diff.removed.length > 0) {
        parts.push(
            `-${diff.removed.length} action(s): ${diff.removed.map((item) => item.id).join(", ")}`,
        );
    }

    if (diff.changed.length > 0) {
        parts.push(
            `~${diff.changed.length} changed action(s): ${diff.changed.map((item) => item.id).join(", ")}`,
        );
    }

    return parts.length > 0
        ? parts.join("; ")
        : "No action/brick changes.";
}

function compareProjectedNodeConfigs(
    fromClientdata: string,
    toClientdata: string,
    flowId: string,
    flowName: string,
): SnapshotNodeChange[] {
    const fromProjection = projectIR(
        importFlowToIR(flowId, flowName, fromClientdata),
    );
    const toProjection = projectIR(
        importFlowToIR(flowId, flowName, toClientdata),
    );
    const fromNodes = new Map(
        fromProjection.nodes.map((node) => [node.id, node]),
    );
    const toNodes = new Map(
        toProjection.nodes.map((node) => [node.id, node]),
    );
    const sharedIds = [...fromNodes.keys()]
        .filter((id) => toNodes.has(id))
        .sort();
    const changes: SnapshotNodeChange[] = [];

    for (const id of sharedIds) {
        const fromNode = fromNodes.get(id)!;
        const toNode = toNodes.get(id)!;
        const configChanges = structuralDiff(
            fromNode.config,
            toNode.config,
            `nodes.${id}.config`,
        );

        if (fromNode.brick !== toNode.brick) {
            configChanges.unshift({
                path: `nodes.${id}.brick`,
                operation: "changed",
                from: fromNode.brick,
                to: toNode.brick,
            });
        }

        if (configChanges.length > 0) {
            changes.push({
                id,
                brick: toNode.brick,
                configChanges,
            });
        }
    }

    return changes;
}

export function compareSnapshotData(
    from: SnapshotManifest,
    fromClientdata: string,
    to: SnapshotManifest,
    toClientdata: string,
): DetailedSnapshotDiff {
    const fromIr = importFlowToIR(from.flowId, from.flowName, fromClientdata);
    const toIr = importFlowToIR(to.flowId, to.flowName, toClientdata);
    const semantic = compareSemanticIR(fromIr, toIr);
    const fromActions = new Map(
        from.summary.actions.map((item) => [item.id, item.brick]),
    );
    const toActions = new Map(
        to.summary.actions.map((item) => [item.id, item.brick]),
    );
    const added = [...toActions]
        .filter(([id]) => !fromActions.has(id))
        .map(([id, brick]) => ({ id, brick }));
    const removed = [...fromActions]
        .filter(([id]) => !toActions.has(id))
        .map(([id, brick]) => ({ id, brick }));
    const changed = [...fromActions]
        .filter(([id, brick]) =>
            toActions.has(id) &&
            toActions.get(id) !== brick,
        )
        .map(([id, fromBrick]) => ({
            id,
            fromBrick,
            toBrick: toActions.get(id)!,
        }));
    const result: DetailedSnapshotDiff = {
        fromSnapshotId: from.id,
        toSnapshotId: to.id,
        rawHashChanged: from.hash !== to.hash,
        semanticEquivalent: semantic.equivalent,
        semanticDifferences: semantic.differences,
        added,
        removed,
        changed,
        nodeChanges: compareProjectedNodeConfigs(
            fromClientdata,
            toClientdata,
            from.flowId,
            from.flowName,
        ),
        description: "",
    };

    result.description = describeChanges(result);
    return result;
}

export function compareRawSnapshotData(
    from: SnapshotManifest,
    fromClientdata: string,
    to: SnapshotManifest,
    toClientdata: string,
): RawSnapshotDiff {
    const fromObject = JSON.parse(fromClientdata) as unknown;
    const toObject = JSON.parse(toClientdata) as unknown;
    const changes = structuralDiff(fromObject, toObject);

    return {
        fromSnapshotId: from.id,
        toSnapshotId: to.id,
        changes,
        changeCount: changes.length,
    };
}