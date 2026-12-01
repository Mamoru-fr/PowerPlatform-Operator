import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { config } from "../core/config.js";

interface DonorGroup {
    key: string;
    connector: string;
    operationId: string;
    type: string;
    count: number;
    parameterKeys: string[];
    representativeFile?: string;
}

interface DonorReport {
    sourceMode: string;
    scannedFlows: number;
    matchedActions: number;
    errorCount: number;
    groups: DonorGroup[];
}

const EXPORT_CONNECTORS = new Set(["sharepoint", "outlook", "teams"]);

function block(path: string, content: string): string {
    return [
        `===== FILE: ${path} =====`,
        content.trimEnd(),
        "===== END FILE =====",
        "",
    ].join("\n");
}

export async function exportDonorBundle() {
    const donorDirectory = resolve(config.outputDir, "donors");
    const report = JSON.parse(
        await readFile(resolve(donorDirectory, "report.json"), "utf8"),
    ) as DonorReport;

    if (report.sourceMode !== "SOLUTION") {
        throw new Error("Run donor:scan with DONOR_SOURCE=SOLUTION before donor:export.");
    }
    if (report.errorCount !== 0) {
        throw new Error(`Donor scan contains ${report.errorCount} error(s).`);
    }

    const groups = report.groups.filter((group) => EXPORT_CONNECTORS.has(group.connector));
    if (groups.length === 0) {
        throw new Error("No SharePoint, Outlook or Teams donors found in the latest scan.");
    }

    const manifest = {
        version: 1,
        scannedFlows: report.scannedFlows,
        matchedActions: report.matchedActions,
        exportedGroups: groups.map((group) => ({
            connector: group.connector,
            operationId: group.operationId,
            type: group.type,
            count: group.count,
            parameterKeys: group.parameterKeys,
        })),
    };

    let output = block("manifest.json", JSON.stringify(manifest, null, 2));

    for (const group of groups) {
        if (!group.representativeFile) {
            throw new Error(`Missing representative file for ${group.key}. Re-run donor:scan.`);
        }
        const donor = await readFile(resolve(donorDirectory, group.representativeFile), "utf8");
        JSON.parse(donor);
        output += block(`representatives/${basename(group.representativeFile)}`, donor);
    }

    const outputFile = resolve(donorDirectory, "donor-bundle.txt");
    await writeFile(outputFile, output, "utf8");
    return { outputFile, exported: groups.length };
}