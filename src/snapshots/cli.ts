import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { getOptionalEnvironmentValue, getRequiredEnvironmentValue, requireEnvironmentConfirmation } from "../core/environment.js";
import { createSnapshot, deriveSnapshot, diffRawSnapshots, diffSnapshots, importSnapshot, inspectSnapshot, listSnapshots, restoreSnapshot } from "./service.js";
function printList(items: Awaited<ReturnType<typeof listSnapshots>>): void {
    console.table(items.map((item, index) => ({
        index: index + 1,
        id: item.id,
        createdAt: new Date(item.createdAt).toLocaleString(),
        kind: item.kind,
        flow: item.flowName,
        description: item.description,
        nodes: item.summary.nodes,
        hash: item.hash.slice(0, 12),
    })));
}
async function interactiveSnapshotId(): Promise<string> {
    const items = await listSnapshots(getOptionalEnvironmentValue("FLOW_ID"));
    if (!items.length)
        throw new Error("No snapshots available.");
    printList(items);
    const rl = createInterface({ input, output });
    try {
        const answer = await rl.question("Select snapshot number: ");
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || index < 0 || index >= items.length)
            throw new Error("Invalid snapshot selection.");
        return items[index].id;
    }
    finally {
        rl.close();
    }
}
async function main() {
    const command = process.argv[2];
    if (command === "list") {
        printList(await listSnapshots(getOptionalEnvironmentValue("FLOW_ID")));
        return;
    }
    if (command === "create") {
        const result = await createSnapshot({
            flowId: getRequiredEnvironmentValue("FLOW_ID"),
            kind: "MANUAL",
            description: getOptionalEnvironmentValue("SNAPSHOT_DESCRIPTION") ?? "Manual snapshot",
        });
        console.log(JSON.stringify(result, null, 2));
        return;
    }
    if (command === "derive") {
        const preset = getRequiredEnvironmentValue("SNAPSHOT_DERIVE_PRESET");
        const allowedPresets = new Set([
            "manual-required",
            "template-name",
            "remove-connections",
            "legacy-normalization",
        ]);

        if (!allowedPresets.has(preset)) {
            throw new Error(`Unsupported SNAPSHOT_DERIVE_PRESET '${preset}'.`);
        }

        const result = await deriveSnapshot({
            sourceSnapshotId: getRequiredEnvironmentValue("SNAPSHOT_ID"),
            preset: preset as Parameters<typeof deriveSnapshot>[0]["preset"],
            description: getOptionalEnvironmentValue("SNAPSHOT_DESCRIPTION"),
        });

        console.log(JSON.stringify(result, null, 2));
        return;
    }

    if (command === "import") {
        const kind = getOptionalEnvironmentValue("SNAPSHOT_KIND") ?? "MANUAL";
        const allowedKinds = new Set([
            "MANUAL",
            "BEFORE_HOLD",
            "HELD",
            "BEFORE_RESTORE",
            "BEFORE_WRITE",
            "DESIGNER_SAVE",
            "BASELINE",
        ]);

        if (!allowedKinds.has(kind)) {
            throw new Error(`Unsupported SNAPSHOT_KIND '${kind}'.`);
        }

        const result = await importSnapshot({
            flowId: getRequiredEnvironmentValue("FLOW_ID"),
            file: getRequiredEnvironmentValue("SNAPSHOT_FILE"),
            kind: kind as Parameters<typeof importSnapshot>[0]["kind"],
            description: getOptionalEnvironmentValue("SNAPSHOT_DESCRIPTION") ?? "Imported snapshot",
            operationId: getOptionalEnvironmentValue("SNAPSHOT_OPERATION_ID"),
        });

        console.log(JSON.stringify(result, null, 2));
        return;
    }

    if (command === "inspect") {
        console.log(JSON.stringify(await inspectSnapshot(getRequiredEnvironmentValue("SNAPSHOT_ID")), null, 2));
        return;
    }
    if (command === "diff-raw") {
        console.log(JSON.stringify(await diffRawSnapshots(
            getRequiredEnvironmentValue("SNAPSHOT_FROM"),
            getRequiredEnvironmentValue("SNAPSHOT_TO"),
        ), null, 2));
        return;
    }
    if (command === "diff") {
        console.log(JSON.stringify(await diffSnapshots(getRequiredEnvironmentValue("SNAPSHOT_FROM"), getRequiredEnvironmentValue("SNAPSHOT_TO")), null, 2));
        return;
    }
    if (command === "restore" || command === "restore-interactive") {
        requireEnvironmentConfirmation("CONFIRM_WRITE");
        requireEnvironmentConfirmation("CONFIRM_SNAPSHOT_RESTORE");
        const id = command === "restore-interactive"
            ? await interactiveSnapshotId()
            : getRequiredEnvironmentValue("SNAPSHOT_ID");
        console.log(JSON.stringify(await restoreSnapshot(id), null, 2));
        return;
    }
    throw new Error("Usage: snapshot list|create|derive|import|inspect|diff|diff-raw|restore|restore-interactive");
}
main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});