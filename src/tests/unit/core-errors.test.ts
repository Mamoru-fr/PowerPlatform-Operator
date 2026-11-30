import { describe, expect, it } from "vitest";
import { ERROR_CATALOG, explainIssue, explainIssues, getErrorMessage } from "../../../lib/core/errors.js";

describe("core/errors — intégrité du catalogue (D6)", () => {
    it("chaque entrée du catalogue porte un message lisible et une suggestion", () => {
        const codes = Object.keys(ERROR_CATALOG);
        expect(codes.length).toBeGreaterThan(30);
        for (const [code, entry] of Object.entries(ERROR_CATALOG)) {
            expect(entry.message, `catalogue: ${code} sans message`).toBeTruthy();
            expect(entry.suggestion, `catalogue: ${code} sans suggestion`).toBeTruthy();
            expect(entry.message).not.toEqual(code);
        }
    });

    it("explainIssue renvoie message + suggestion pour un code catalogué", () => {
        const explained = explainIssue("CONDITION_BRANCH_MISSING");
        expect(explained.code).toBe("CONDITION_BRANCH_MISSING");
        expect(explained.message.length).toBeGreaterThan(0);
        expect(explained.suggestion.length).toBeGreaterThan(0);
    });

    it("explainIssue ne fabrique pas une explication pour un code inconnu", () => {
        const explained = explainIssue("CODE_QUI_N_EXISTE_PAS");
        expect(explained.message).toContain("non documenté");
        expect(explained.suggestion).toContain("catalogue");
    });

    it("explainIssues enrichit chaque issue sans perdre ses champs", () => {
        const issues = [{ code: "CONDITION_BRANCH_MISSING", nodeId: "orphan" }];
        const explained = explainIssues(issues);
        expect(explained).toHaveLength(1);
        expect(explained[0].nodeId).toBe("orphan");
        expect(explained[0].humanMessage?.length ?? 0).toBeGreaterThan(0);
    });

    it("getErrorMessage extrait le message de toute forme d'erreur", () => {
        expect(getErrorMessage(new Error("boom"))).toBe("boom");
        expect(getErrorMessage("chaîne brute")).toContain("chaîne brute");
        expect(getErrorMessage(undefined)).toBeTruthy();
    });
});
