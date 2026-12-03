import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInflateRaw } from "node:zlib";
import crc32 from "crc/crc32";
import { fromBufferPromise, parseExtraFields } from "yauzl";
import { OperatorError } from "../core/errors.js";

export const RECOVERY_ZIP_LIMITS = Object.freeze({
    archiveBytes: 128 * 1024 * 1024,
    entryBytes: 128 * 1024 * 1024,
    totalBytes: 512 * 1024 * 1024,
    entries: 10_000,
    ratio: 1000,
});

function invalid(): never {
    throw new Error("Invalid recovery ZIP.");
}

/**
 * Validate ZIP32 STORE/DEFLATE using yauzl, without extracting or retaining plaintext.
 * Rejects ZIP64, encryption, alternate Unicode paths, special files, duplicate/unsafe names,
 * prepended/interleaved/trailing data and non-contiguous local records.
 * Limits apply after reception, not to the HTTP response or process RSS. CRC is not authenticity.
 */
export async function validateRecoveryZip(bytes: Buffer): Promise<void> {
    try {
        await validate(bytes);
    } catch {
        throw new OperatorError("RECOVERY_ZIP_INVALID", "Recovery ZIP is invalid, unsupported or exceeds validation limits; details withheld.");
    }
}

async function validate(bytes: Buffer): Promise<void> {
    if (bytes.length < 22 || bytes.length > RECOVERY_ZIP_LIMITS.archiveBytes) invalid();
    const zip = await fromBufferPromise(bytes, { validateEntrySizes: true, strictFileNames: true });
    try {
        if (zip.entryCount === 0 || zip.entryCount > RECOVERY_ZIP_LIMITS.entries) invalid();
        const names = new Set<string>();
        const centralRecords: number[] = [];
        let declaredTotal = 0;
        let actualTotal = 0;
        let nextLocal = 0;
        let centralSize = 0;
        let count = 0;
        let files = 0;
        for await (const entry of zip.eachEntry()) {
            count += 1;
            const directory = entry.fileName.endsWith("/");
            const name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
            const key = name.normalize("NFC").toLowerCase();
            const type = (entry.externalFileAttributes >>> 16) & 0xf000;
            if (entry.generalPurposeBitFlag & 0x0800) {
                new TextDecoder("utf-8", { fatal: true }).decode(entry.fileNameRaw);
            }
            if (count > RECOVERY_ZIP_LIMITS.entries || !entry.canDecodeFileData()
                || ![10, 20].includes(entry.versionNeededToExtract)
                || ((entry.compressionMethod === 8 || (entry.generalPurposeBitFlag & 8)) && entry.versionNeededToExtract !== 20)
                || (entry.generalPurposeBitFlag & ~(entry.compressionMethod === 8 ? 0x080e : 0x0808)) !== 0
                || entry.uncompressedSize > RECOVERY_ZIP_LIMITS.entryBytes
                || entry.uncompressedSize > entry.compressedSize * RECOVERY_ZIP_LIMITS.ratio
                || (declaredTotal += entry.uncompressedSize) > RECOVERY_ZIP_LIMITS.totalBytes
                || entry.relativeOffsetOfLocalHeader !== nextLocal
                || entry.extraFields.some((field) => field.id === 0x0001 || field.id === 0x9901 || field.id === 0x7075)
                || !name || names.has(key) || /[\\:]/.test(name)
                || [...name].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
                || name.split("/").some((part) => !part || part === "." || part === ".." || /[. ]$/.test(part)
                    || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))
                || (type !== 0 && type !== (directory ? 0x4000 : 0x8000))
                || (directory && (entry.uncompressedSize !== 0 || entry.crc32 !== 0))) invalid();
            names.add(key);
            if (!directory) files += 1;
            const local = await zip.readLocalFileHeaderPromise(entry);
            const fields = parseExtraFields(local.extraField);
            const matchingSizes = local.crc32 === entry.crc32 && local.compressedSize === entry.compressedSize
                && local.uncompressedSize === entry.uncompressedSize;
            const placeholders = local.crc32 === 0 && local.compressedSize === 0 && local.uncompressedSize === 0;
            if (local.generalPurposeBitFlag !== entry.generalPurposeBitFlag
                || local.compressionMethod !== entry.compressionMethod
                || local.versionNeededToExtract !== entry.versionNeededToExtract
                || local.lastModFileTime !== entry.lastModFileTime || local.lastModFileDate !== entry.lastModFileDate
                || !local.fileName.equals(entry.fileNameRaw)
                || (!matchingSizes && (!(entry.generalPurposeBitFlag & 8) || !placeholders))
                || fields.some((field) => field.id === 0x0001 || field.id === 0x9901 || field.id === 0x7075)) invalid();
            nextLocal = local.fileDataStart + entry.compressedSize;
            if (entry.generalPurposeBitFlag & 8) {
                const matches = (offset: number) => offset + 12 <= bytes.length
                    && bytes.readUInt32LE(offset) === entry.crc32
                    && bytes.readUInt32LE(offset + 4) === entry.compressedSize
                    && bytes.readUInt32LE(offset + 8) === entry.uncompressedSize;
                const descriptor = bytes.readUInt32LE(nextLocal) === 0x08074b50 && matches(nextLocal + 4)
                    ? nextLocal + 4 : nextLocal;
                if (!matches(descriptor)) invalid();
                nextLocal = descriptor + 12;
            }
            const recordSize = 46 + entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength;
            centralRecords.push(recordSize);
            centralSize += recordSize;
            const source = await zip.openReadStreamPromise(entry, { decodeFileData: false });
            let size = 0;
            let checksum: number | undefined;
            const sink = new Writable({
                write(chunk: Buffer, _encoding, done) {
                    size += chunk.length;
                    actualTotal += chunk.length;
                    if (size > entry.uncompressedSize || size > RECOVERY_ZIP_LIMITS.entryBytes
                        || actualTotal > RECOVERY_ZIP_LIMITS.totalBytes) {
                        done(new Error("Recovery ZIP output limit exceeded."));
                        return;
                    }
                    checksum = crc32(chunk, checksum);
                    done();
                },
            });
            if (entry.compressionMethod === 8) {
                const inflater = createInflateRaw();
                await pipeline(source, inflater, sink);
                if (inflater.bytesWritten !== entry.compressedSize) invalid();
            } else {
                await pipeline(source, sink);
            }
            if (size !== entry.uncompressedSize || (checksum ?? 0) !== entry.crc32) invalid();
        }
        // yauzl parses the records; require exact classic ZIP coverage, including the EOCD comment.
        const end = nextLocal + centralSize;
        if (count !== zip.entryCount || files === 0 || end + 22 > bytes.length
            || bytes.readUInt32LE(end) !== 0x06054b50
            || bytes.readUInt16LE(end + 4) !== 0 || bytes.readUInt16LE(end + 6) !== 0
            || bytes.readUInt16LE(end + 8) !== count || bytes.readUInt16LE(end + 10) !== count
            || bytes.readUInt32LE(end + 12) !== centralSize || bytes.readUInt32LE(end + 16) !== nextLocal
            || end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length) invalid();
        // yauzl does not expose/validate the per-entry "disk number start" field.
        let central = nextLocal;
        for (const recordSize of centralRecords) {
            if (bytes.readUInt16LE(central + 34) !== 0) invalid();
            central += recordSize;
        }
    } finally {
        zip.close();
    }
}
