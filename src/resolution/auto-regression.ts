import { resolveResourceCandidate } from "./auto.js";

async function main(): Promise<void> {
    const one = await resolveResourceCandidate({
        resourceName: "test_resource",
        candidates: [{ id: "only" }],
        id: (item) => item.id,
        label: (item) => item.id,
    });
    if (one.id !== "only") {
        throw new Error("Single candidate was not selected automatically.");
    }
    const explicit = await resolveResourceCandidate({
        resourceName: "test_resource",
        candidates: [{ id: "a" }, { id: "b" }],
        requestedId: "b",
        id: (item) => item.id,
        label: (item) => item.id,
    });
    if (explicit.id !== "b") {
        throw new Error("Explicit candidate selection failed.");
    }
    console.log("PASS: resource resolution single and explicit selection");
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});