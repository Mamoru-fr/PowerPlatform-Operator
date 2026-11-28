import { sha256 } from "../core/hash.js";

export interface HoldHashObservation {
    hash: string;
    etag: string | null;
}

export interface HoldHashDecision {
    safe: boolean;
    stabilized: boolean;
    expectedHash: string;
    first: HoldHashObservation;
    second?: HoldHashObservation;
}

export function observeClientdata(
    clientdata: string,
    etag: string | null,
): HoldHashObservation {
    return {
        hash: sha256(clientdata),
        etag,
    };
}

export function decideHoldHash(
    expectedHash: string,
    first: HoldHashObservation,
    second?: HoldHashObservation,
): HoldHashDecision {
    if (first.hash === expectedHash) {
        return {
            safe: true,
            stabilized: false,
            expectedHash,
            first,
        };
    }
    return {
        safe: second?.hash === expectedHash,
        stabilized: second?.hash === expectedHash,
        expectedHash,
        first,
        second,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectDiffPaths(
    expected: unknown,
    actual: unknown,
    path: string,
    output: string[],
    limit: number,
): void {
    if (output.length >= limit || Object.is(expected, actual)) {
        return;
    }
    if (Array.isArray(expected) && Array.isArray(actual)) {
        const length = Math.max(expected.length, actual.length);
        for (let index = 0; index < length && output.length < limit; index += 1) {
            collectDiffPaths(expected[index], actual[index], `${path}[${index}]`, output, limit);
        }
        return;
    }
    if (isRecord(expected) && isRecord(actual)) {
        const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
        for (const key of keys) {
            if (output.length >= limit) {
                break;
            }
            const childPath = path ? `${path}.${key}` : key;
            if (!Object.hasOwn(expected, key) || !Object.hasOwn(actual, key)) {
                output.push(childPath);
                continue;
            }
            collectDiffPaths(expected[key], actual[key], childPath, output, limit);
        }
        return;
    }
    output.push(path || "$root");
}

export function rawClientdataDiffPaths(
    expectedClientdata: string,
    actualClientdata: string,
    limit = 20,
): string[] {
    try {
        const output: string[] = [];
        collectDiffPaths(
            JSON.parse(expectedClientdata),
            JSON.parse(actualClientdata),
            "",
            output,
            limit,
        );
        return output;
    }
    catch {
        return ["$unparseable-clientdata"];
    }
}