import { describe, expect, it } from "vitest";
import { scaffoldBrick } from "../../lib/connectors/scaffold.js";

/**
 * C2.3 — connector:scaffold : générer le squelette complet d'une brique
 * OpenAPI dédiée depuis son contrat réel (la voie d'ajout massif : l'IA
 * relève le contrat, le scaffold écrit les 4 blocs, l'humain colle).
 * La compilation + la validation sont GRATUITES via compileNativeOpenApi
 * (NATIVE_OPENAPI_BRICKS + REQUIRED_PARAMETERS).
 */
describe("connector:scaffold — le squelette d'une brique dédiée", () => {
    it("génère les 4 blocs + la fixture depuis le contrat réel", () => {
        const scaffold = scaffoldBrick({
            brickId: "excel.CreateTable",
            label: "Create table",
            family: "excel",
            apiId: "/providers/Microsoft.PowerApps/apis/shared_excelonlinebusiness",
            operationId: "CreateTable",
            connectionName: "shared_excelonlinebusiness",
            requiredParameters: ["source", "table/name"],
            sampleParameters: { source: "sites/example", "table/name": "Démo" },
        });
        // 1. OPERATION_HOSTS
        expect(scaffold.operationHost).toContain('CreateTable: { apiId: "/providers/Microsoft.PowerApps/apis/shared_excelonlinebusiness"');
        // 2. NATIVE_OPENAPI_BRICKS
        expect(scaffold.nativeBricks).toContain('["excel.CreateTable", "CreateTable"]');
        // 3. REQUIRED_PARAMETERS (contrat donor)
        expect(scaffold.requiredParameters).toContain('CreateTable: ["source", "table/name"]');
        // 4. manifeste du registre
        expect(scaffold.manifest).toContain('native("excel.CreateTable", "Create table"');
        // la fixture matrice est un JSON valide
        const fixture = JSON.parse(scaffold.fixtureJson);
        expect(fixture.nodes.some((n: { brick: string }) => n.brick === "excel.CreateTable")).toBe(true);
        // les instructions nomment les fichiers cibles
        expect(scaffold.instructions.join("\n")).toContain("bricks/microsoft/compiler.ts");
        expect(scaffold.instructions.join("\n")).toContain("bricks/sdk.ts");
    });

    it("rejette un brickId mal formé (lisiblement, D6)", () => {
        expect(() => scaffoldBrick({
            brickId: "PasValide",
            label: "x",
            family: "excel",
            apiId: "/providers/Microsoft.PowerApps/apis/shared_excelonlinebusiness",
            operationId: "CreateTable",
            connectionName: "shared_excelonlinebusiness",
        })).toThrow(/family\.Operation/);
    });
});
