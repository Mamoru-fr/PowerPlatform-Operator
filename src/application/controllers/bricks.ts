import type { ApplicationCommand } from "../command.js";
import { bricks, type BrickManifest } from "../../lib/bricks/sdk.js";

export type BrickListOutput = BrickManifest[];

export const brickListCommand: ApplicationCommand<void, BrickListOutput> = {
    id: "brick.list",
    description: "List Operator bricks.",
    effect: "READ",
    async execute(): Promise<BrickListOutput> {
        return bricks.map((brick) => ({ ...brick }));
    },
};
