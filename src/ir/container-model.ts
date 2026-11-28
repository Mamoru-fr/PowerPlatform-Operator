import type { IREdge } from "./model.js";
export type ContainerBranch = string;
export interface ContainerEdge extends IREdge {
    branch?: ContainerBranch;
}
export function getContainerBranch(edge: IREdge): string | undefined {
    return (edge as ContainerEdge).branch;
}
export function setContainerBranch(edge: IREdge, branch: string): ContainerEdge {
    return { ...edge, branch };
}