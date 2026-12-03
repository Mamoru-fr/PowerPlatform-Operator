import { resolve } from "node:path";

export function getOutputDirectory(): string {
    return resolve(process.env.OUTPUT_DIR ?? "./output");
}
