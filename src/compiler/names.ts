import type { IRNode, OperatorIR } from "../ir/model.js";
export function powerAutomateName(id: string): string {
    const raw = id.startsWith("actions/") ? (id.split("/").at(-1) ?? id) : id;
    let value = raw.replace(/[^A-Za-z0-9_]/g, "_");
    if (!/^[A-Za-z_]/.test(value))
        value = `_${value}`;
    return value || "Action";
}
export function buildActionNameMap(ir: OperatorIR): Map<string, string> {
    return new Map(ir.nodes.map(n => [n.id, powerAutomateName(n.id)]));
}
export function validateActionNames(ir: OperatorIR) {
    const byName = new Map<string, string[]>();
    for (const n of ir.nodes.filter(n => n.brick !== "core.manualTrigger" && !n.brick.endsWith("Trigger"))) {
        const name = powerAutomateName(n.id);
        byName.set(name, [...(byName.get(name) ?? []), n.id]);
    }
    return [...byName.entries()].filter(([, ids]) => ids.length > 1).map(([name, ids]) => ({
        level: "error" as const,
        code: "NORMALIZED_ACTION_NAME_COLLISION",
        nodeId: ids[0],
        message: `Action IDs ${ids.map(x => `'${x}'`).join(", ")} normalize to '${name}'.`
    }));
}
export function rewriteActionReferences<T>(value: T, names: Map<string, string>): T {
    function visit(v: unknown): unknown {
        if (typeof v === "string") {
            let out = v;
            for (const [id, name] of names) {
                if (id === name)
                    continue;
                const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                out = out.replace(new RegExp(`(body|outputs|items|actions)\\((['"])${escaped}\\2\\)`, `g`), (_m, fn, q) => `${fn}(${q}${name}${q})`);
            }
            return out;
        }
        if (Array.isArray(v))
            return v.map(visit);
        if (v && typeof v === "object")
            return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, visit(x)]));
        return v;
    }
    return visit(value) as T;
}