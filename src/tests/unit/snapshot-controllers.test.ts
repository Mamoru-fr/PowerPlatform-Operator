import "./snapshot-store.js";
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AccessToken } from "@azure/identity";
import { CommandRegistry } from "../../application/registry.js";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import type { SnapshotManifest } from "../../lib/snapshots/model.js";

// Mock du repository Dataverse pour snapshot.restore (écriture live mockée).
const getFlowMock = vi.hoisted(() => vi.fn());
const updateClientDataMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
    updateClientData: (...args: unknown[]) => updateClientDataMock(...args),
}));

const FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";

const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {
                /* offline test */
            },
        },
    },
};

function minimalClientdata(actionValue: string): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                parameters: {
                    $connections: { "value": {} },
                },
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: {
                        type: "Compose",
                        runAfter: {},
                        inputs: actionValue,
                    },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs snapshot.* (READ, offline — la chaîne registre → runCommand)", () => {
    it("liste un magasin vide sans erreur (count 0)", async () => {
        const result = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", {});
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(0);
            expect(result.data.snapshots).toEqual([]);
        }
    });

    it("crée un snapshot offline (clientdata fourni) et le liste", async () => {
        const created = await run<SnapshotManifest>("snapshot.create", {
            flowId: FLOW_ID,
            description: "test create offline",
            clientdata: minimalClientdata("@'premier'"),
            flowName: "Flow test",
        });
        expect(created.ok).toBe(true);
        if (created.ok) {
            const manifest: SnapshotManifest = created.data;
            expect(manifest.kind).toBe("MANUAL");
            expect(manifest.flowId).toBe(FLOW_ID);
            expect(manifest.description).toBe("test create offline");
        }

        const listed = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        expect(listed.ok).toBe(true);
        if (listed.ok) {
            expect(listed.data.count).toBe(1);
        }
    });

    it("inspecte un snapshot existant", async () => {
        const listed = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        expect(listed.ok).toBe(true);
        if (!listed.ok) {
            return;
        }
        const id = listed.data.snapshots[0]?.id;
        expect(id).toBeDefined();
        const inspected = await run<{ manifest: SnapshotManifest; directory: string }>("snapshot.inspect", { snapshotId: id });
        expect(inspected.ok).toBe(true);
        if (inspected.ok) {
            expect(inspected.data.manifest.id).toBe(id);
        }
    });

    it("refuse un inspect sans snapshotId (négatif)", async () => {
        const refused = await run("snapshot.inspect", {});
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_ID_MISSING");
        }
    });

    it("répond SNAPSHOT_NOT_FOUND pour un id inconnu (négatif)", async () => {
        const refused = await run("snapshot.inspect", { snapshotId: "snapshot-00000000-0000-4080-8000-000000000000" });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_NOT_FOUND");
        }
    });

    it("dérive un variant avec preset remove-connections (parentSnapshotId lié)", async () => {
        const listed = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        expect(listed.ok).toBe(true);
        if (!listed.ok) {
            return;
        }
        const id = listed.data.snapshots[0]?.id;
        const derived = await run<SnapshotManifest>("snapshot.derive", { sourceSnapshotId: id, preset: "remove-connections" });
        expect(derived.ok).toBe(true);
        if (derived.ok) {
            expect(derived.data.parentSnapshotId).toBe(id);
        }
    });

    it("refuse un preset inconnu (négatif)", async () => {
        const listed = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        if (!listed.ok) {
            throw new Error(listed.message);
        }
        const id = listed.data.snapshots[0]?.id;
        const refused = await run("snapshot.derive", { sourceSnapshotId: id, preset: "unknown-preset" });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_PRESET_INVALID");
        }
    });

    it("diff et diff.raw comparent deux snapshots du même flow", async () => {
        await run("snapshot.create", {
            flowId: FLOW_ID,
            description: "second état",
            clientdata: minimalClientdata("@'second'"),
            flowName: "Flow test",
        });
        const listed = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        expect(listed.ok).toBe(true);
        if (!listed.ok) {
            return;
        }
        expect(listed.data.count).toBeGreaterThanOrEqual(2);
        const fromId = listed.data.snapshots[0]?.id;
        const toId = listed.data.snapshots.at(-1)?.id;

        const diff = await run("snapshot.diff", { fromId, toId });
        expect(diff.ok).toBe(true);
        const diffRaw = await run("snapshot.diff.raw", { fromId, toId });
        expect(diffRaw.ok).toBe(true);
    });

    it("refuse un import sans file (négatif offline — le reste exige le live)", async () => {
        const refused = await run("snapshot.import", { flowId: FLOW_ID, description: "sans file" });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_FILE_MISSING");
        }
    });

    it("refuse un kind inconnu à la création (négatif)", async () => {
        const refused = await run("snapshot.create", {
            flowId: FLOW_ID,
            description: "kind invalide",
            kind: "NOT_A_KIND",
            clientdata: minimalClientdata("@'x'"),
            flowName: "Flow test",
        });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_KIND_INVALID");
        }
    });

    it("les snapshot.* READ sont enregistrés comme contrôleurs réels (plus catalogOnly)", () => {
        const registry: CommandRegistry = getCommandRegistry();
        for (const id of ["snapshot.list", "snapshot.inspect", "snapshot.create", "snapshot.derive", "snapshot.import", "snapshot.diff", "snapshot.diff.raw"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
            expect(descriptor?.help?.catalogOnly).toBe(false);
        }
    });
});

describe("contrôleur snapshot.restore (WRITE — safety snapshot puis restauration vérifiée)", () => {
    let live: { name: string; clientdata: string };

    beforeEach(() => {
        live = { name: "Flow test", clientdata: minimalClientdata("@'état live'") };
        getFlowMock.mockReset();
        updateClientDataMock.mockReset();
        getFlowMock.mockImplementation(async () => ({
            etag: 'W/"1"',
            body: { workflowid: FLOW_ID, name: live.name, clientdata: live.clientdata },
        }));
        updateClientDataMock.mockImplementation(async (_flowId: string, clientdata: string) => {
            live.clientdata = clientdata;
        });
    });

    async function createOfflineSnapshot(value: string, description: string): Promise<string> {
        const created = await run<SnapshotManifest>("snapshot.create", {
            flowId: FLOW_ID,
            description,
            clientdata: minimalClientdata(value),
            flowName: "Flow test",
        });
        if (!created.ok) {
            throw new Error(created.message);
        }
        return created.data.id;
    }

    it("restaure le snapshot : safety snapshot BEFORE_RESTORE d'abord, puis write vérifié par hash", async () => {
        const before = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        const beforeCount = before.ok ? before.data.count : 0;
        const targetId = await createOfflineSnapshot("@'état cible'", "snapshot à restaurer");

        const result = await runCommand<unknown, { restored: SnapshotManifest; safetySnapshot: SnapshotManifest; verified: boolean }>(
            "snapshot.restore",
            { snapshotId: targetId },
            { context, confirmedWrite: true },
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.restored.id).toBe(targetId);
            expect(result.data.safetySnapshot.kind).toBe("BEFORE_RESTORE");
            expect(result.data.safetySnapshot.parentSnapshotId).toBe(targetId);
            expect(result.data.verified).toBe(true);
        }
        // le live mocké a bien reçu le clientdata du snapshot cible
        expect(live.clientdata).toBe(minimalClientdata("@'état cible'"));
        expect(updateClientDataMock).toHaveBeenCalledTimes(1);
        // la safety snapshot est dans le magasin (count +2 : cible + safety)
        const after = await run<{ snapshots: SnapshotManifest[]; count: number }>("snapshot.list", { flowId: FLOW_ID });
        if (after.ok) {
            expect(after.data.count).toBe(beforeCount + 2);
        }
    });

    it("sans confirmation : WRITE_CONFIRMATION_REQUIRED, le contrôleur ne s'exécute pas (négatif)", async () => {
        const targetId = await createOfflineSnapshot("@'état cible 2'", "snapshot à restaurer 2");
        const refused = await run("snapshot.restore", { snapshotId: targetId });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(getFlowMock).not.toHaveBeenCalled();
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("sans snapshotId : SNAPSHOT_ID_MISSING (négatif)", async () => {
        const refused = await runCommand("snapshot.restore", {}, { context, confirmedWrite: true });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_ID_MISSING");
        }
    });

    it("id inconnu : SNAPSHOT_NOT_FOUND (négatif)", async () => {
        const refused = await runCommand("snapshot.restore", { snapshotId: "snapshot-00000000-0000-4080-8000-000000000000" }, { context, confirmedWrite: true });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("SNAPSHOT_NOT_FOUND");
        }
    });

    it("flow live au nom différent : FLOW_IDENTITY_MISMATCH, rien n'est écrit (négatif)", async () => {
        const targetId = await createOfflineSnapshot("@'état cible 3'", "snapshot d'un autre flow");
        live.name = "Autre flow";
        const refused = await runCommand("snapshot.restore", { snapshotId: targetId }, { context, confirmedWrite: true });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("FLOW_IDENTITY_MISMATCH");
        }
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("snapshot.restore est enregistré comme contrôleur réel (WRITE, plus catalogOnly)", () => {
        const descriptor = getCommandRegistry().list().find((command) => command.id === "snapshot.restore");
        expect(descriptor).toBeDefined();
        expect(descriptor?.effect).toBe("WRITE");
        expect(descriptor?.help?.catalogOnly).toBe(false);
        expect(descriptor?.help?.input).toContain("snapshotId");
    });
});
