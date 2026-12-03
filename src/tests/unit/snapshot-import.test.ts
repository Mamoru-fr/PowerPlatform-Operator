import "./snapshot-store.js";
import { describe, expect, it, vi } from "vitest";
import type { AccessToken } from "@azure/identity";
import { runCommand } from "../../application/run.js";
import type { CommandResult } from "../../application/result.js";
import type { ApplicationContext } from "../../application/context.js";
import { snapshotTestOutputDir } from "./snapshot-store.js";
import type { SnapshotManifest } from "../../lib/snapshots/model.js";

vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: vi.fn(async () => ({
        etag: "W\"live\"",
        body: { workflowid: "flow-1", name: "Flow test", clientdata: "{}" },
    })),
}));

const FLOW_ID = "00000000-0000-4000-8000-000000000001";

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

async function run<TOutput>(id: string, input: unknown): Promise<CommandResult<TOutput>> {
    return runCommand(id, input, { context });
}

function minimalClientdata(): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: { type: "Compose", runAfter: {}, inputs: "@'test'" },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

describe("snapshot.import (interop avec les artefacts du magasin)", () => {
    it("réimporte le clientdata.json exporté par snapshot.create (enveloppe RECOVERY)", async () => {
        const created = await run<SnapshotManifest>("snapshot.create", {
            flowId: FLOW_ID,
            description: "source du réimport",
            clientdata: minimalClientdata(),
            flowName: "Flow test",
        });
        expect(created.ok).toBe(true);
        if (!created.ok) {
            return;
        }

        const imported = await run<SnapshotManifest>("snapshot.import", {
            flowId: FLOW_ID,
            file: `${snapshotTestOutputDir}/snapshots/${created.data.id}/clientdata.json`,
            description: "réimport du propre export du magasin",
        });
        expect(imported.ok).toBe(true);
        if (imported.ok) {
            expect(imported.data.flowName).toBe("Flow test");
            expect(imported.data.summary.nodes).toBe(created.data.summary.nodes);
        }
    });

    it("continue d'accepter un clientdata brut du designer (sans enveloppe)", async () => {
        const { writeFile, mkdir } = await import("node:fs/promises");
        const file = `${snapshotTestOutputDir}/designer-export.json`;
        await mkdir(snapshotTestOutputDir, { recursive: true });
        await writeFile(file, minimalClientdata(), "utf8");

        const imported = await run<SnapshotManifest>("snapshot.import", {
            flowId: FLOW_ID,
            file,
            description: "export designer brut",
        });
        expect(imported.ok).toBe(true);
    });
});
