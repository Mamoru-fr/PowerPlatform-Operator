import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { SnapshotManifest } from "../../lib/snapshots/model.js";
import type { SnapshotDerivationPreset } from "../../lib/snapshots/derive.js";
import {
    createSnapshot,
    deriveSnapshot,
    diffRawSnapshots,
    diffSnapshots,
    importSnapshot,
    inspectSnapshot,
    listSnapshots,
    restoreSnapshot,
} from "../../lib/snapshots/service.js";

const SNAPSHOT_KINDS = ["MANUAL", "BEFORE_HOLD", "HELD", "BEFORE_RESTORE", "BEFORE_WRITE", "DESIGNER_SAVE", "BASELINE"] as const;
type SnapshotKind = (typeof SNAPSHOT_KINDS)[number];

const DERIVATION_PRESETS = ["manual-required", "template-name", "remove-connections", "legacy-normalization"] as const;

function requireSnapshotId(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SNAPSHOT_ID_MISSING", `Field '${field}' is required.`);
    }
    return value;
}

function parseKind(value: unknown): SnapshotKind {
    if (value === undefined || value === null) {
        return "MANUAL";
    }
    if (typeof value !== "string" || !SNAPSHOT_KINDS.includes(value as SnapshotKind)) {
        throw new OperatorError("SNAPSHOT_KIND_INVALID", `Unknown snapshot kind '${String(value)}'.`);
    }
    return value as SnapshotKind;
}

function parsePreset(value: unknown): SnapshotDerivationPreset {
    if (typeof value !== "string" || !DERIVATION_PRESETS.includes(value as SnapshotDerivationPreset)) {
        throw new OperatorError("SNAPSHOT_PRESET_INVALID", `Unknown derivation preset '${String(value)}'.`);
    }
    return value as SnapshotDerivationPreset;
}

export interface SnapshotListInput {
    flowId?: string;
}
export interface SnapshotListOutput {
    snapshots: SnapshotManifest[];
    count: number;
}

export const snapshotListCommand: ApplicationCommand<SnapshotListInput, SnapshotListOutput> = {
    id: "snapshot.list",
    description: "List stored flow snapshots (optionally filtered by flow).",
    effect: "READ",
    help: {
        input: "{ flowId?: string } — omit flowId to list every snapshot in the local store.",
        example: {},
    },
    async execute(input: SnapshotListInput): Promise<SnapshotListOutput> {
        const snapshots = await listSnapshots(input?.flowId);
        return { snapshots, count: snapshots.length };
    },
};

export interface SnapshotInspectOutput {
    manifest: SnapshotManifest;
    directory: string;
}

export const snapshotInspectCommand: ApplicationCommand<{ snapshotId: string }, SnapshotInspectOutput> = {
    id: "snapshot.inspect",
    description: "Inspect one stored flow snapshot.",
    effect: "READ",
    help: {
        input: "{ snapshotId: string } — an id from snapshot.list.",
        example: { snapshotId: "snapshot-20260101-00000000-ab12cd34" },
    },
    async execute(input): Promise<SnapshotInspectOutput> {
        const snapshotId = requireSnapshotId(input?.snapshotId, "snapshotId");
        return inspectSnapshot(snapshotId);
    },
};

export interface SnapshotCreateInput {
    flowId: string;
    description: string;
    kind?: SnapshotKind;
    /** Without clientdata the live flow is fetched (requires auth); with clientdata + flowName the capture is offline. */
    clientdata?: string;
    flowName?: string;
    etag?: string;
}

export const snapshotCreateCommand: ApplicationCommand<SnapshotCreateInput, SnapshotManifest> = {
    id: "snapshot.create",
    description: "Capture the current flow definition into the local snapshot store.",
    effect: "READ",
    help: {
        input: "{ flowId: string, description: string, kind?: SnapshotKind, clientdata?: string, flowName?: string, etag?: string } — without clientdata the live flow is fetched (auth required).",
        example: { flowId: "af183d61-9827-f111-8342-0022489a401e", description: "avant modification du compose" },
    },
    async execute(input: SnapshotCreateInput): Promise<SnapshotManifest> {
        if (typeof input?.flowId !== "string" || input.flowId.trim() === "") {
            throw new OperatorError("SNAPSHOT_ID_MISSING", "Field 'flowId' is required.");
        }
        return createSnapshot({
            flowId: input.flowId,
            kind: parseKind(input.kind),
            description: input.description ?? `Captured via operator_run for flow ${input.flowId}`,
            clientdata: input.clientdata,
            flowName: input.flowName,
            etag: input.etag,
        });
    },
};

export interface SnapshotDeriveInput {
    sourceSnapshotId: string;
    preset: SnapshotDerivationPreset;
    description?: string;
}

export const snapshotDeriveCommand: ApplicationCommand<SnapshotDeriveInput, SnapshotManifest> = {
    id: "snapshot.derive",
    description: "Create a local diagnostic variant from a snapshot (offline).",
    effect: "READ",
    help: {
        input: "{ sourceSnapshotId: string, preset: 'manual-required' | 'template-name' | 'remove-connections' | 'legacy-normalization', description?: string }",
        example: { sourceSnapshotId: "snapshot-20260101-00000000-ab12cd34", preset: "remove-connections" },
    },
    async execute(input: SnapshotDeriveInput): Promise<SnapshotManifest> {
        const sourceSnapshotId = requireSnapshotId(input?.sourceSnapshotId, "sourceSnapshotId");
        return deriveSnapshot({
            sourceSnapshotId,
            preset: parsePreset(input.preset),
            description: input?.description,
        });
    },
};

export interface SnapshotImportInput {
    flowId: string;
    file: string;
    description?: string;
    kind?: SnapshotKind;
}

export const snapshotImportCommand: ApplicationCommand<SnapshotImportInput, SnapshotManifest> = {
    id: "snapshot.import",
    description: "Import local clientdata into the snapshot store (fetches the live flow name — auth required).",
    effect: "READ",
    help: {
        input: "{ flowId: string, file: string, description?: string, kind?: SnapshotKind } — file is the path to a clientdata JSON export.",
        example: { flowId: "af183d61-9827-f111-8342-0022489a401e", file: "./exports/clientdata.json" },
    },
    async execute(input: SnapshotImportInput): Promise<SnapshotManifest> {
        if (typeof input?.flowId !== "string" || input.flowId.trim() === "") {
            throw new OperatorError("SNAPSHOT_ID_MISSING", "Field 'flowId' is required.");
        }
        if (typeof input?.file !== "string" || input.file.trim() === "") {
            throw new OperatorError("SNAPSHOT_FILE_MISSING", "Field 'file' is required.");
        }
        return importSnapshot({
            flowId: input.flowId,
            file: input.file,
            kind: parseKind(input.kind),
            description: input.description ?? `Imported from ${input.file} via operator_run`,
        });
    },
};

export interface SnapshotDiffInput {
    fromId: string;
    toId: string;
}

export const snapshotDiffCommand: ApplicationCommand<SnapshotDiffInput, Awaited<ReturnType<typeof diffSnapshots>>> = {
    id: "snapshot.diff",
    description: "Compare two stored flow snapshots (semantic view).",
    effect: "READ",
    help: {
        input: "{ fromId: string, toId: string } — both snapshots must belong to the same flow.",
        example: { fromId: "snapshot-20260101-00000000-ab12cd34", toId: "snapshot-20260102-00000000-ef56gh78" },
    },
    async execute(input: SnapshotDiffInput) {
        const fromId = requireSnapshotId(input?.fromId, "fromId");
        const toId = requireSnapshotId(input?.toId, "toId");
        return diffSnapshots(fromId, toId);
    },
};

export const snapshotDiffRawCommand: ApplicationCommand<SnapshotDiffInput, Awaited<ReturnType<typeof diffRawSnapshots>>> = {
    id: "snapshot.diff.raw",
    description: "Compare raw clientdata for two snapshots.",
    effect: "READ",
    help: {
        input: "{ fromId: string, toId: string } — both snapshots must belong to the same flow.",
        example: { fromId: "snapshot-20260101-00000000-ab12cd34", toId: "snapshot-20260102-00000000-ef56gh78" },
    },
    async execute(input: SnapshotDiffInput) {
        const fromId = requireSnapshotId(input?.fromId, "fromId");
        const toId = requireSnapshotId(input?.toId, "toId");
        return diffRawSnapshots(fromId, toId);
    },
};

export interface SnapshotRestoreInput {
    snapshotId: string;
}

export type SnapshotRestoreOutput = Awaited<ReturnType<typeof restoreSnapshot>>;

/**
 * Restaure un snapshot sur le flow live. Le service prend la safety
 * snapshot (kind BEFORE_RESTORE) AVANT d'écrire, puis vérifie le hash
 * de l'état restauré — le contrôleur n'est qu'un wrapper validant.
 */
export const snapshotRestoreCommand: ApplicationCommand<SnapshotRestoreInput, SnapshotRestoreOutput> = {
    id: "snapshot.restore",
    description: "Restore a selected snapshot after creating a safety snapshot.",
    effect: "WRITE",
    help: {
        input: "{ snapshotId: string } — the flow is captured as a BEFORE_RESTORE safety snapshot first, then the selected snapshot is restored and hash-verified.",
        example: { snapshotId: "snapshot-20260101-00000000-ab12cd34" },
    },
    async execute(input: SnapshotRestoreInput): Promise<SnapshotRestoreOutput> {
        const snapshotId = requireSnapshotId(input?.snapshotId, "snapshotId");
        return restoreSnapshot(snapshotId);
    },
};
