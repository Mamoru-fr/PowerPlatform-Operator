import { describe, expect, it } from "vitest";
import {
    partiallyMask,
    redactForArtifact,
    redactForConsole,
    redactSensitiveString,
} from "../../lib/security/redaction.js";

describe("security/redaction — chaînes (politique DIAGNOSTIC)", () => {
    it("masque les paramètres sensibles d'une URL", () => {
        const out = redactSensitiveString("https://example.com/file?sig=SECRETVALUE123&name=doc");
        expect(out).not.toContain("SECRETVALUE123");
        expect(out).toContain("name=doc");
    });

    it("masque un Bearer token", () => {
        const out = redactSensitiveString("Authorization: Bearer abc.def.ghi-secret");
        expect(out).not.toContain("abc.def.ghi-secret");
        expect(out).toMatch(/Bearer /i);
    });

    it("ne touche pas à une URL sans secret", () => {
        const plain = "https://example.com/file?name=doc&page=2";
        expect(redactSensitiveString(plain)).toBe(plain);
    });

    it("masque partiellement en conservant la longueur vraisemblable", () => {
        const masked = partiallyMask("SUPERSECRETVALUE");
        expect(masked).not.toContain("SUPERSECRETVALUE".slice(4, -4));
        expect(masked.length).toBeLessThanOrEqual(16);
    });

    it("un secret très court produit un masque non vide", () => {
        expect(partiallyMask("abc")).toMatch(/^\*+$/);
    });
});

describe("security/redaction — objets (console vs artifact)", () => {
    it("redactForConsole masque les clés sensibles en profondeur", () => {
        const out = redactForConsole({
            name: "flow",
            inputs: {
                password: "hunter2",
                hostname: "example.com",
            },
        }) as Record<string, unknown>;
        expect((out.inputs as Record<string, unknown>).password).not.toBe("hunter2");
        expect((out.inputs as Record<string, unknown>).hostname).toBe("example.com");
        expect(out.name).toBe("flow");
    });

    it("redactForArtifact masque les identifiants structurels (id, dataset, table)", () => {
        const out = redactForArtifact({
            id: "00000000-0000-0000-0000-000000000001",
            dataset: "sample-data",
            table: "accounts",
            label: "accounts list",
        }) as Record<string, unknown>;
        expect(out.id).not.toBe("00000000-0000-0000-0000-000000000001");
        expect(out.dataset).not.toBe("sample-data");
        expect(out.table).not.toBe("accounts");
        expect(out.label).toBe("accounts list");
    });

    it("redactForConsole traverse les tableaux", () => {
        const out = redactForConsole([{ token: "SECRET" }, { safe: 1 }]) as Array<Record<string, unknown>>;
        expect(out[0].token).not.toBe("SECRET");
        expect(out[1]).toEqual({ safe: 1 });
    });
});
