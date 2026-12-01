import type { ApplicationCommand } from "../command.js";
import { bricks, type BrickManifest } from "../../lib/bricks/sdk.js";

export type BrickListOutput = BrickManifest[];

export const brickListCommand: ApplicationCommand<void, BrickListOutput> = {
    id: "brick.list",
    description: "List Operator bricks.",
    effect: "READ",
    help: {
        input: "none — the catalog is static (generated docs: npm run docs:reference).",
        example: undefined,
    },
    async execute(): Promise<BrickListOutput> {
        return bricks.map((brick) => ({ ...brick }));
    },
};
