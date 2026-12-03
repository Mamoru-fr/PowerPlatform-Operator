import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, unlink, writeFile } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type { TokenProvider } from "./auth/token-provider.js";
import { OperatorError } from "./core/errors.js";
import { config } from "./core/config.js";
import { allPages } from "./dataverse/paging.js";
import { dv } from "./dataverse/client.js";
import type { ArtifactEnvelope } from "./security/artifact-policy.js";
import { buildComponentTypeRegistry, describeType, registry, type RegistryEntry } from "./registry.js";
import { guid } from "./dataverse/query.js";
import { RECOVERY_ZIP_LIMITS, validateRecoveryZip } from "./security/recovery-zip.js";

export interface SolutionExportInput {
    solutionName: string;
    managed: boolean;
    fileName: string;
}

export interface SolutionExportOutput {
    path: string;
    metadataPath: string;
    artifactSecurityClass: "RECOVERY";
    warning: string;
}

function validateExportInput(input: unknown): SolutionExportInput {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new OperatorError("SOLUTION_EXPORT_INVALID_INPUT", "Invalid export input.");
    }
    const record = input as Record<string, unknown>;
    if (Object.keys(record).some((key) => !["solutionName", "managed", "fileName"].includes(key))
        || typeof record.solutionName !== "string"
        || !/^[A-Za-z0-9_]{1,128}$/.test(record.solutionName)
        || typeof record.managed !== "boolean"
        || typeof record.fileName !== "string"
        || !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}\.zip$/i.test(record.fileName)) {
        throw new OperatorError("SOLUTION_EXPORT_INVALID_INPUT", "Provide a solution unique name, a managed boolean and a safe ZIP filename.");
    }
    return { solutionName: record.solutionName, managed: record.managed, fileName: record.fileName };
}

async function decodeExport(body: unknown): Promise<Buffer> {
    const value = body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).ExportSolutionFile
        : undefined;
    if (typeof value !== "string" || value.length === 0
        || value.length > 4 * Math.ceil(RECOVERY_ZIP_LIMITS.archiveBytes / 3)
        || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
        throw new OperatorError("SOLUTION_EXPORT_INVALID_RESPONSE", "Dataverse did not return canonical base64.");
    }
    const bytes = Buffer.from(value, "base64");
    try {
        if (bytes.toString("base64") !== value) {
            throw new Error("Invalid ZIP encoding.");
        }
        await validateRecoveryZip(bytes);
    } catch {
        throw new OperatorError("SOLUTION_EXPORT_INVALID_RESPONSE", "Export ZIP is invalid, unsupported or exceeds validation limits; details withheld.");
    }
    return bytes;
}

async function removeOwnedFile(path: string, file: FileHandle): Promise<void> {
    const [opened, current] = await Promise.all([file.stat(), lstat(path)]);
    if (opened.dev !== current.dev || opened.ino !== current.ino) {
        throw new Error("Cannot verify ownership for cleanup.");
    }
    await unlink(path);
}

export async function exportSolution(input: unknown, tokenProvider: TokenProvider): Promise<SolutionExportOutput> {
    const request = validateExportInput(input);
    let response: unknown;
    try {
        const result = await dv<unknown>("ExportSolution", {
            method: "POST",
            body: JSON.stringify({ SolutionName: request.solutionName, Managed: request.managed }),
        }, { tokenProvider });
        response = result.body;
    } catch {
        throw new OperatorError("SOLUTION_EXPORT_REQUEST_FAILED", "Dataverse export failed; response details withheld.");
    }
    const bytes = await decodeExport(response);
    const directory = resolve(config.outputDir, "exports");
    const path = resolve(directory, request.fileName);
    const metadataPath = `${path}.recovery.json`;
    const metadata: ArtifactEnvelope<{ fileName: string; format: "zip" }> = {
        artifactSecurityClass: "RECOVERY",
        generatedAt: new Date().toISOString(),
        payload: { fileName: request.fileName, format: "zip" },
    };
    let zipFile: FileHandle | undefined;
    let metadataFile: FileHandle | undefined;
    let writeFailed = false;
    const cleanupFailed: Array<"zip" | "metadata"> = [];
    const closeFailed: Array<"zip" | "metadata"> = [];
    try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        zipFile = await open(path, "wx", 0o600);
        metadataFile = await open(metadataPath, "wx", 0o600);
        await zipFile.chmod(0o600);
        await metadataFile.chmod(0o600);
        await zipFile.writeFile(bytes);
        await metadataFile.writeFile(JSON.stringify(metadata, null, 2), "utf8");
    } catch {
        writeFailed = true;
        for (const [kind, filePath, file] of [["zip", path, zipFile], ["metadata", metadataPath, metadataFile]] as const) {
            if (!file) continue;
            try {
                await removeOwnedFile(filePath, file);
            } catch {
                cleanupFailed.push(kind);
            }
        }
    }
    for (const [kind, file] of [["zip", zipFile], ["metadata", metadataFile]] as const) {
        if (!file) continue;
        try {
            await file.close();
        } catch {
            closeFailed.push(kind);
        }
    }
    if (writeFailed) {
        const message = cleanupFailed.length || closeFailed.length
            ? "Export write failed; cleanup or close also failed. Sensitive artifacts or open handles may remain."
            : "Export could not be saved exclusively; existing files were not overwritten.";
        throw new OperatorError("SOLUTION_EXPORT_WRITE_FAILED", message, { cleanupFailed, closeFailed });
    }
    if (closeFailed.length) {
        throw new OperatorError("SOLUTION_EXPORT_CLOSE_FAILED", "Export close failed after writing. Sensitive artifacts or open handles may remain; export integrity is unconfirmed.", { closeFailed });
    }
    return {
        path,
        metadataPath,
        artifactSecurityClass: "RECOVERY",
        warning: "An unmanaged export contains only published customizations; this is not a complete backup. No customizations were published. The RECOVERY ZIP may be sensitive and is not encrypted.",
    };
}

export interface SolutionImportInput {
    zipfile: string;
    importJobId: string;
}

export interface SolutionImportOutput {
    importJobId: string;
    asyncOperationId: string;
    state: "accepted";
    warning: string;
}

export async function importSolution(input: unknown, tokenProvider: TokenProvider): Promise<SolutionImportOutput> {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new OperatorError("SOLUTION_IMPORT_INVALID_INPUT", "Provide a ZIP path and an import job GUID.");
    }
    const request = input as Record<string, unknown>;
    if (Object.keys(request).some((key) => key !== "zipfile" && key !== "importJobId")
        || typeof request.zipfile !== "string" || !request.zipfile.trim()
        || typeof request.importJobId !== "string") {
        throw new OperatorError("SOLUTION_IMPORT_INVALID_INPUT", "Provide only a ZIP path and an import job GUID.");
    }
    let importJobId: string;
    try {
        importJobId = guid(request.importJobId);
        if (importJobId === "00000000-0000-0000-0000-000000000000") throw new Error("Empty GUID.");
    } catch {
        throw new OperatorError("SOLUTION_IMPORT_INVALID_INPUT", "The import job ID must be a non-empty GUID.");
    }
    if (!tokenProvider || typeof tokenProvider.getToken !== "function") {
        throw new OperatorError("TOKEN_PROVIDER_REQUIRED", "A delegated token provider is required.");
    }
    let file: FileHandle | undefined;
    let bytes: Buffer;
    try {
        const info = await lstat(request.zipfile);
        if (!info.isFile() || info.isSymbolicLink() || info.size < 22 || info.size > RECOVERY_ZIP_LIMITS.archiveBytes) {
            throw new Error("Invalid input file.");
        }
        file = await open(request.zipfile, constants.O_RDONLY | constants.O_NOFOLLOW);
        const opened = await file.stat();
        if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino || opened.size !== info.size) {
            throw new Error("Input file changed.");
        }
        bytes = Buffer.alloc(opened.size);
        let offset = 0;
        while (offset < bytes.length) {
            const read = await file.read(bytes, offset, bytes.length - offset, offset);
            if (read.bytesRead === 0) throw new Error("Input file truncated.");
            offset += read.bytesRead;
        }
        if ((await file.stat()).size !== bytes.length) throw new Error("Input file changed.");
    } catch {
        throw new OperatorError("SOLUTION_IMPORT_FILE_INVALID", "The ZIP file is unreadable, unsafe or exceeds the size limit.");
    } finally {
        await file?.close();
    }
    await validateRecoveryZip(bytes);
    let body: unknown;
    try {
        ({ body } = await dv<unknown>("ImportSolutionAsync", {
            method: "POST",
            body: JSON.stringify({
                CustomizationFile: bytes.toString("base64"),
                ImportJobId: importJobId,
                OverwriteUnmanagedCustomizations: false,
                PublishWorkflows: false,
            }),
        }, { tokenProvider }));
    } catch (error: unknown) {
        if (error instanceof OperatorError && /^DATAVERSE_HTTP_4(?!08)\d\d$/.test(error.code)) {
            throw new OperatorError(error.code, "Dataverse rejected the import request; details withheld.");
        }
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "Import may have started. Inspect the import job before retrying.", { importJobId });
    }
    let asyncOperationId: string;
    try {
        if (!body || typeof body !== "object" || !("AsyncOperationId" in body)
            || typeof body.AsyncOperationId !== "string") throw new Error("Missing async ID.");
        asyncOperationId = guid(body.AsyncOperationId);
        if (asyncOperationId === "00000000-0000-0000-0000-000000000000") throw new Error("Empty GUID.");
    } catch {
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "Import may have started, but its async operation ID is missing. Inspect the import job before retrying.", { importJobId });
    }
    return {
        importJobId,
        asyncOperationId,
        state: "accepted",
        warning: "Accepted does not mean completed. Imported flows may be activated and shared unmanaged customizations may be overwritten; inspect import results.",
    };
}

export interface SolutionImportStatusInput {
    importJobId: string;
}

export interface SolutionImportStatusOutput {
    importJobId: string;
    progress: number | null;
    createdOn: string | null;
    startedOn: string | null;
    completedOn: string | null;
    completion: "recorded" | "not_reported";
    outcome: "unknown";
}

function invalidImportStatus(): never {
    throw new OperatorError("IMPORT_JOB_RESPONSE_INVALID", "Dataverse returned an invalid import job response.");
}

function importStatusDate(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== "string"
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
        || !Number.isFinite(Date.parse(value))) return invalidImportStatus();
    return value;
}

export async function getSolutionImportStatus(
    input: SolutionImportStatusInput,
    tokenProvider: TokenProvider,
): Promise<SolutionImportStatusOutput> {
    let id: string;
    try {
        if (!input || typeof input.importJobId !== "string") throw new Error("Missing ID.");
        id = guid(input.importJobId);
        if (id === "00000000-0000-0000-0000-000000000000") throw new Error("Empty ID.");
    } catch {
        throw new OperatorError("IMPORT_JOB_ID_INVALID", "importJobId must be a non-empty GUID.");
    }
    let body: unknown;
    try {
        ({ body } = await dv<unknown>(
            `importjobs(${id})?$select=importjobid,progress,createdon,startedon,completedon`,
            {},
            { tokenProvider },
        ));
    } catch (error: unknown) {
        if (error instanceof OperatorError
            && (error.code === "DATAVERSE_NOT_FOUND" || /^DATAVERSE_HTTP_\d{3}$/.test(error.code))) {
            throw new OperatorError(error.code, "Dataverse could not retrieve the import job.");
        }
        throw new OperatorError("IMPORT_JOB_READ_FAILED", "Could not retrieve the import job from Dataverse.");
    }
    if (!isRecord(body)) return invalidImportStatus();
    try {
        if (typeof body.importjobid !== "string" || guid(body.importjobid) !== id) return invalidImportStatus();
    } catch {
        return invalidImportStatus();
    }
    const progress = body.progress;
    if (progress !== null && progress !== undefined
        && (typeof progress !== "number" || !Number.isFinite(progress) || progress < 0 || progress > 100)) {
        return invalidImportStatus();
    }
    const completedOn = importStatusDate(body.completedon);
    return {
        importJobId: id,
        progress: progress ?? null,
        createdOn: importStatusDate(body.createdon),
        startedOn: importStatusDate(body.startedon),
        completedOn,
        completion: completedOn === null ? "not_reported" : "recorded",
        outcome: "unknown",
    };
}

export interface SolutionVersionInput {
    solutionId: string;
    version: string;
}

export interface SolutionVersionResult {
    solutionId: string;
    previousVersion: string;
    version: string;
}

type Version = readonly [number, number, number, number];

function parseVersion(value: unknown, field: string): Version {
    if (typeof value !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) {
        throw new OperatorError(
            "SOLUTION_VERSION_INVALID",
            `${field} must use four canonical non-negative numeric parts (major.minor.build.revision).`,
        );
    }
    const parts = value.split(".").map(Number);
    if (!parts.every(Number.isSafeInteger)) {
        throw new OperatorError("SOLUTION_VERSION_INVALID", `${field} contains a numeric part outside the safe integer range.`);
    }
    return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function compareVersions(left: Version, right: Version): number {
    for (let index = 0; index < left.length; index += 1) {
        const difference = left[index]! - right[index]!;
        if (difference !== 0) return difference;
    }
    return 0;
}

function requiredEtag(value: unknown): string {
    if (typeof value !== "string" || !/^(?:W\/)?"[\x21\x23-\x7E\x80-\xFF]*"(?![\s\S])/.test(value)) {
        throw new OperatorError(
            "SOLUTION_VERSION_ETAG_REQUIRED",
            "Dataverse did not return a valid non-wildcard ETag; refusing an unconditional solution update.",
        );
    }
    return value;
}

function isDataverseClientError(error: unknown): boolean {
    if (!(error instanceof OperatorError)) {
        return false;
    }
    if (error.code === "DATAVERSE_NOT_FOUND" || error.code === "DATAVERSE_ETAG_CONFLICT") {
        return true;
    }
    const status = /^DATAVERSE_HTTP_(\d{3})$/.exec(error.code)?.[1];
    return status !== undefined && Number(status) >= 400 && Number(status) < 500 && Number(status) !== 408;
}

export async function updateSolutionVersion(
    input: SolutionVersionInput,
    tokenProvider?: TokenProvider,
): Promise<SolutionVersionResult> {
    if (!input || typeof input !== "object") {
        throw new OperatorError("SOLUTION_VERSION_INVALID_INPUT", "A solutionId and version are required.");
    }
    const solutionId = guid(input.solutionId);
    const targetVersion = parseVersion(input.version, "version");
    const { body, etag } = await (tokenProvider === undefined
        ? dv<Record<string, unknown>>(
            `solutions(${solutionId})?$select=solutionid,ismanaged,version`,
            { method: "GET" },
        )
        : dv<Record<string, unknown>>(
            `solutions(${solutionId})?$select=solutionid,ismanaged,version`,
            { method: "GET" },
            { tokenProvider },
        ));

    if (body?.ismanaged !== false) {
        throw new OperatorError(
            "SOLUTION_VERSION_MANAGED",
            "Only a solution explicitly identified as unmanaged can be versioned.",
        );
    }
    if (typeof body.version !== "string") {
        throw new OperatorError("SOLUTION_VERSION_INVALID", "Dataverse solution version is missing.");
    }
    const previousVersion = body.version;
    const currentVersion = parseVersion(previousVersion, "Dataverse solution version");
    if (compareVersions(targetVersion, currentVersion) <= 0) {
        throw new OperatorError(
            "SOLUTION_VERSION_NOT_INCREASING",
            "The requested solution version must be strictly greater than the current version.",
        );
    }
    const concurrencyEtag = requiredEtag(etag ?? body["@odata.etag"]);

    try {
        if (tokenProvider === undefined) {
            await dv(`solutions(${solutionId})`, {
                method: "PATCH",
                headers: { "If-Match": concurrencyEtag },
                body: JSON.stringify({ version: input.version }),
            });
        } else {
            await dv(`solutions(${solutionId})`, {
                method: "PATCH",
                headers: { "If-Match": concurrencyEtag },
                body: JSON.stringify({ version: input.version }),
            }, { tokenProvider });
        }
    } catch (error: unknown) {
        if (isDataverseClientError(error)) throw error;
        throw new OperatorError(
            "WRITE_RESULT_UNCERTAIN",
            "The solution version update may have succeeded. Re-read the solution before any retry.",
        );
    }

    return {
        solutionId,
        previousVersion,
        version: input.version,
    };
}

export interface SolutionPacInput {
    folder: string;
    zipfile: string;
}

function pacPaths(input: SolutionPacInput): SolutionPacInput {
    if (!input || typeof input.folder !== "string" || typeof input.zipfile !== "string" ||
        !input.folder.trim() || !input.zipfile.trim() ||
        /[\0\r\n]/.test(input.folder) || /[\0\r\n]/.test(input.zipfile) ||
        extname(input.zipfile).toLowerCase() !== ".zip") {
        throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "A source folder and a ZIP file path are required.");
    }
    return { folder: resolve(input.folder), zipfile: resolve(input.zipfile) };
}

function isMissing(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function runPac(action: "pack" | "unpack", paths: SolutionPacInput): Promise<void> {
    await new Promise<void>((success, failure) => {
        const fail = (error: unknown) => failure(isMissing(error)
            ? new OperatorError("SOLUTION_PAC_MISSING", "PAC CLI not found; install it and retry.")
            : new OperatorError("SOLUTION_PAC_FAILED", "PAC solution operation failed."));
        try {
            execFile("pac", ["solution", action, "--zipfile", paths.zipfile, "--folder", paths.folder],
                { encoding: "utf8", maxBuffer: 1024 * 1024 }, (error) => {
                    if (error) fail(error);
                    else success();
                });
        } catch (error) {
            fail(error);
        }
    });
}

async function containsFile(directory: string): Promise<boolean> {
    const pending = [directory];
    while (pending.length > 0) {
        const current = pending.pop()!;
        for (const entry of await readdir(current, { withFileTypes: true })) {
            if (entry.isFile()) return true;
            if (entry.isDirectory()) pending.push(join(current, entry.name));
        }
    }
    return false;
}

export async function packSolution(input: SolutionPacInput): Promise<{ ok: true }> {
    const paths = pacPaths(input);
    let reservation: { dev: number; ino: number };
    try {
        if (!(await lstat(paths.folder)).isDirectory()) {
            throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "The source must be a directory.");
        }
        const output = await open(paths.zipfile, "wx", 0o600);
        try {
            reservation = await output.stat();
        } finally {
            await output.close();
        }
    } catch (error) {
        if (error instanceof OperatorError) throw error;
        throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "The source directory or new ZIP output is invalid or inaccessible.");
    }
    try {
        await runPac("pack", paths);
        const result = await lstat(paths.zipfile);
        if (!result.isFile() || result.size === 0) {
            throw new OperatorError("SOLUTION_PAC_FAILED", "PAC solution operation failed: no nonempty ZIP was produced.");
        }
        if (process.platform !== "win32" && (result.mode & 0o077) !== 0) {
            throw new OperatorError("SOLUTION_PAC_FAILED", "PAC produced a ZIP with unsafe permissions; inspect the output path.");
        }
    } catch (error) {
        const failure = error instanceof OperatorError
            ? error
            : new OperatorError("SOLUTION_PAC_FAILED", "PAC solution operation failed: the ZIP output could not be verified.");
        try {
            const current = await lstat(paths.zipfile);
            if (current.dev === reservation.dev && current.ino === reservation.ino) {
                await unlink(paths.zipfile);
            }
        } catch (cleanupError) {
            if (!isMissing(cleanupError)) {
                throw new OperatorError("SOLUTION_PAC_CLEANUP_FAILED", `${failure.message} Output ZIP cleanup failed.`);
            }
        }
        throw failure;
    }
    return { ok: true };
}

export async function unpackSolution(input: SolutionPacInput): Promise<{ ok: true }> {
    const paths = pacPaths(input);
    try {
        if (!(await lstat(paths.zipfile)).isFile()) {
            throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "The ZIP input must be a file.");
        }
        try {
            await mkdir(paths.folder);
        } catch (error) {
            if (isMissing(error)) throw error;
            const directory = await lstat(paths.folder);
            if (!directory.isDirectory() || (await readdir(paths.folder)).length !== 0) {
                throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "The destination must be a new or empty directory.");
            }
        }
    } catch (error) {
        if (error instanceof OperatorError) throw error;
        throw new OperatorError("SOLUTION_PAC_INVALID_INPUT", "The ZIP input or destination is invalid or inaccessible.");
    }
    await runPac("unpack", paths);
    try {
        if (!(await containsFile(paths.folder))) {
            throw new OperatorError("SOLUTION_PAC_FAILED", "PAC solution operation failed: no files were extracted.");
        }
    } catch (error) {
        if (error instanceof OperatorError) throw error;
        throw new OperatorError("SOLUTION_PAC_FAILED", "PAC solution operation failed: extracted files could not be verified.");
    }
    return { ok: true };
}

/** Ligne Dataverse brute : le Web API renvoie du JSON libre. */
type DvRow = Record<string, unknown>;
function isRecord(value: unknown): value is DvRow {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const componentTypeMetadataQuery = "EntityDefinitions?$select=ObjectTypeCode,LogicalName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,DisplayName,IsCustomEntity,OwnershipType";

export async function resolveComponentTypeMetadata(types: readonly number[]) {
    const componentTypes = new Map<number, RegistryEntry>(registry);
    if (!types.some(type => !componentTypes.has(type))) {
        return { componentTypes, entityDefinitions: [] as DvRow[] };
    }

    const [componentTypeSet, entityDefinitions] = await Promise.all([
        dv<DvRow>("GlobalOptionSetDefinitions(Name='componenttype')?$Select=Options"),
        allPages<DvRow>(componentTypeMetadataQuery),
    ]);
    const options = componentTypeSet.body.Options;
    if (!Array.isArray(options)) {
        throw new Error("Dataverse componenttype metadata did not include its Options.");
    }
    const validOptions = options.filter(isRecord);
    if (validOptions.length !== options.length) {
        throw new Error("Dataverse componenttype metadata contains an invalid option.");
    }
    return {
        componentTypes: buildComponentTypeRegistry(validOptions, entityDefinitions),
        entityDefinitions,
    };
}

export async function exploreSolution(solutionId: string) {
    solutionId = guid(solutionId);
    const solution = (await dv<DvRow>(`solutions(${solutionId})?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon`)).body;
    const components = await allPages<DvRow>(`solutioncomponents?$select=solutioncomponentid,_solutionid_value,objectid,componenttype&$filter=_solutionid_value eq ${solutionId}`);
    const { componentTypes } = await resolveComponentTypeMetadata(
        components.map(component => Number(component.componenttype)),
    );
    const grouped: Record<string, DvRow[]> = {};
    for (const c of components) {
        const type = Number(c.componenttype);
        const d = componentTypes.get(type) ?? describeType(type);
        (grouped[d.kind] ??= []).push({ ...c, componentLabel: d.label });
    }
    // Resolve names for the two high-value types already proven in this environment.
    for (const kind of ["workflow", "webResource"]) {
        const list = grouped[kind] ?? [];
        const d = list[0] ? describeType(Number(list[0].componenttype)) : undefined;
        if (!d?.entitySet || !d.idField)
            continue;
        const map = new Map<string, DvRow>();
        for (const part of chunks(list.map(x => x.objectid).filter(Boolean), 20)) {
            const filter = part.map(id => `${d.idField} eq ${id}`).join(" or ");
            const select = kind === "workflow" ? "workflowid,name,category,statecode,statuscode,modifiedon" : "webresourceid,name,displayname,webresourcetype,modifiedon";
            const rows = await allPages<DvRow>(`${d.entitySet}?$select=${select}&$filter=${encodeURIComponent(filter)}`);
            for (const row of rows)
                map.set(String(row[d.idField]), row);
        }
        grouped[kind] = list.map(x => ({ ...x, resolved: map.get(String(x.objectid)) ?? null }));
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = resolve(config.outputDir, "executions", `${stamp}_solution-explore_${solutionId}`);
    await mkdir(dir, { recursive: true });
    const counts = Object.fromEntries(Object.entries(grouped).map(([k, v]) => [k, v.length]));
    const summary = { solution, componentCount: components.length, counts, unresolvedTypes: [...new Set((grouped.unknown ?? []).map(x => x.componenttype))] };
    await writeFile(resolve(dir, "summary.json"), JSON.stringify(summary, null, 2));
    await writeFile(resolve(dir, "components.json"), JSON.stringify(components, null, 2));
    for (const [kind, rows] of Object.entries(grouped))
        await writeFile(resolve(dir, `${kind}.json`), JSON.stringify(rows, null, 2));
    return { dir, summary };
}