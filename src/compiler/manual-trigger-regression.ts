import type { IRNode } from "../ir/model.js";
import { compileTrigger } from "./bricks.js";

function manualTrigger(config: Record<string, unknown>): IRNode {
    return {
        id: "trigger",
        brick: "core.manualTrigger",
        label: "Manual Trigger",
        support: "native",
        risk: "LOW",
        config,
    };
}

function requiredValues(trigger: ReturnType<typeof compileTrigger>): unknown {
    const inputs = trigger.inputs as Record<string, unknown>;
    const schema = inputs.schema as Record<string, unknown>;
    return schema.required;
}

function assertArrayEquals(
    actual: unknown,
    expected: string[],
    message: string,
): void {
    if (
        !Array.isArray(actual) ||
        JSON.stringify(actual) !== JSON.stringify(expected)
    ) {
        throw new Error(
            `${message}. Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}.`,
        );
    }
}

const compilerOptions = {};
const defaultTrigger = compileTrigger(
    manualTrigger({}),
    compilerOptions,
);

assertArrayEquals(
    requiredValues(defaultTrigger),
    [],
    "Manual trigger must emit an empty required array when none is configured",
);

const configuredTrigger = compileTrigger(
    manualTrigger({
        inputs: {
            schema: {
                type: "object",
                properties: {
                    text: {
                        type: "string",
                    },
                },
                required: ["text"],
            },
        },
    }),
    compilerOptions,
);

assertArrayEquals(
    requiredValues(configuredTrigger),
    ["text"],
    "Manual trigger must preserve configured required properties",
);

console.log("PASS: manual trigger required array normalization");