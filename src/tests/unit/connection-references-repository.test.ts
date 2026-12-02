import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Leçon live AGL (§1.4.1) : sur ce tenant les connection references portent
 * componenttype 10156, pas 372 — le détour par solutioncomponents renvoyait
 * de faux zéros (les 7 vraies références d'Odyssée invisibles). Le filtrage
 * par solution doit être un filtre OData serveur sur
 * connectionreferences._solutionid_value, requête standard sur le lookup.
 */
const allPagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));

import { runCommand } from "../../application/run.js";
import { listEnvironmentConnectionReferences } from "../../lib/connection-references/repository.js";
import type {
    ConnectionReferenceListInput,
    ConnectionReferenceListOutput,
} from "../../application/controllers/connection-references.js";

const SOLUTION_ID = "8f4a1c2d-3b4e-4f5a-9c8d-7e6f5a4b3c2d";
const SOLUTION_REF_IDS = [
    "11111111-1111-1111-1111-111111111111",
    "22222222-2222-2222-2222-222222222222",
    "33333333-3333-3333-3333-333333333333",
];

interface RawRef {
    connectionreferenceid: string;
    connectionreferencelogicalname: string;
    connectionreferencedisplayname: string;
    connectorid: string;
    connectionid: string;
}

function rawRef(id: string, logicalName: string): RawRef {
    return {
        connectionreferenceid: id,
        connectionreferencelogicalname: logicalName,
        connectionreferencedisplayname: `Display ${logicalName}`,
        connectorid: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps",
        connectionid: `conn-${id.slice(0, 8)}`,
    };
}

/** 7 références dans l'environnement (Odyssée), 3 appartiennent à la solution. */
const ENVIRONMENT_REFS: RawRef[] = [
    rawRef(SOLUTION_REF_IDS[0], "agl_sharedcommondataserviceforapps_cdf1f"),
    rawRef(SOLUTION_REF_IDS[1], "agl_sharedsharepointonline_b543e"),
    rawRef(SOLUTION_REF_IDS[2], "agl_sharedoffice365_91c2a"),
    rawRef("44444444-4444-4444-4444-444444444444", "other_sharedsql_d7777"),
    rawRef("55555555-5555-5555-5555-555555555555", "other_sharedexcel_aa111"),
    rawRef("66666666-6666-6666-6666-666666666666", "other_sharedteams_bb222"),
    rawRef("77777777-7777-7777-7777-777777777777", "other_sharedapprovals_cc333"),
];

describe("connection references — filtrage par solution (leçon AGL §1.4.1)", () => {
    let paths: string[];

    beforeEach(() => {
        allPagesMock.mockReset();
        paths = [];
        allPagesMock.mockImplementation(async (path: unknown) => {
            const requestPath = String(path);
            paths.push(requestPath);
            if (requestPath.startsWith("connectionreferences")) {
                const filterMatch = /\$filter=_solutionid_value eq ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(requestPath);
                if (filterMatch) {
                    // Filtrage serveur simulé : seules les refs de la solution remontent.
                    return ENVIRONMENT_REFS.filter((row) => SOLUTION_REF_IDS.includes(row.connectionreferenceid));
                }
                return ENVIRONMENT_REFS;
            }
            // Tenant AGL : componenttype 372 ne matche aucune connection reference.
            if (requestPath.startsWith("solutioncomponents")) {
                return [];
            }
            throw new Error(`Unexpected Dataverse query in test: ${requestPath}`);
        });
    });

    it("filtre côté serveur sur _solutionid_value — aucun détour solutioncomponents/componenttype 372", async () => {
        const refs = await listEnvironmentConnectionReferences(SOLUTION_ID);
        expect(refs).toHaveLength(3);
        expect(refs.map((item) => item.id).toSorted()).toEqual(SOLUTION_REF_IDS.toSorted());
        expect(paths).toHaveLength(1);
        expect(paths[0]).toContain(`$filter=_solutionid_value eq ${SOLUTION_ID}`);
        expect(paths[0]).not.toContain("componenttype");
        expect(paths.join(" ")).not.toContain("solutioncomponents");
        expect(refs[0]?.solutionIds).toEqual([SOLUTION_ID]);
    });

    it("sans solutionId : liste l'environnement entier, sans filtre OData", async () => {
        const refs = await listEnvironmentConnectionReferences();
        expect(refs).toHaveLength(7);
        expect(paths).toHaveLength(1);
        expect(paths[0]).not.toContain("$filter");
    });

    it("solutionId invalide → SOLUTION_ID_INVALID catalogué via le contrôleur", async () => {
        const result = await runCommand<ConnectionReferenceListInput, ConnectionReferenceListOutput>(
            "connection-reference.list",
            { solutionId: "not-a-guid" },
        );
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_INVALID");
        }
    });
});
