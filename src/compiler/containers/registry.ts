import type { ContainerCompiler } from "./model.js";
import { conditionCompiler } from "./compilers/condition.js";
import { foreachCompiler } from "./compilers/foreach.js";
import { scopeCompiler } from "./compilers/scope.js";
import { switchCompiler } from "./compilers/switch.js";
import { untilCompiler } from "./compilers/until.js";
const compilers = new Map<string, ContainerCompiler>();
export function registerContainerCompiler(compiler: ContainerCompiler): void {
    if (compilers.has(compiler.brick)) {
        throw new Error(`Container compiler '${compiler.brick}' is already registered.`);
    }
    compilers.set(compiler.brick, compiler);
}
export function getContainerCompiler(brick: string): ContainerCompiler | undefined {
    return compilers.get(brick);
}
export function listContainerCompilers(): ContainerCompiler[] {
    return [...compilers.values()];
}
for (const compiler of [conditionCompiler, scopeCompiler, foreachCompiler, switchCompiler, untilCompiler]) {
    registerContainerCompiler(compiler);
}