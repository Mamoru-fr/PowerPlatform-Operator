import { deflateRawSync } from "node:zlib";
import crc32 from "crc/crc32";

export function solutionZip(
    entries = [{ name: "solution.xml", data: Buffer.from("<ImportExportXml />") }],
    deflated = false,
    descriptor = false,
): Buffer {
    const locals: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    for (const { name, data } of entries) {
        const filename = Buffer.from(name);
        const compressed = deflated ? deflateRawSync(data) : data;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(descriptor ? 8 : 0, 6);
        local.writeUInt16LE(deflated ? 8 : 0, 8);
        if (!descriptor) {
            local.writeUInt32LE(crc32(data), 14);
            local.writeUInt32LE(compressed.length, 18);
            local.writeUInt32LE(data.length, 22);
        }
        local.writeUInt16LE(filename.length, 26);
        const record = Buffer.alloc(46);
        record.writeUInt32LE(0x02014b50);
        record.writeUInt16LE(20, 4);
        record.writeUInt16LE(20, 6);
        local.copy(record, 8, 6, 26);
        record.writeUInt32LE(crc32(data), 16);
        record.writeUInt32LE(compressed.length, 20);
        record.writeUInt32LE(data.length, 24);
        record.writeUInt16LE(filename.length, 28);
        record.writeUInt32LE(offset, 42);
        const trailer = Buffer.alloc(descriptor ? 16 : 0);
        if (descriptor) {
            trailer.writeUInt32LE(0x08074b50);
            trailer.writeUInt32LE(crc32(data), 4);
            trailer.writeUInt32LE(compressed.length, 8);
            trailer.writeUInt32LE(data.length, 12);
        }
        locals.push(local, filename, compressed, trailer);
        central.push(record, filename);
        offset += local.length + filename.length + compressed.length + trailer.length;
    }
    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}
