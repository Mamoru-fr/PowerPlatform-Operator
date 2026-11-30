import { describe, expect, it } from "vitest";
import {
    isGuid,
    isIntegerInRange,
    isNonEmptyString,
    isOneOf,
    requireRecordField,
    requireStringField,
    requireValueField,
} from "../../../lib/core/fields.js";

describe("core/fields — gardes de type", () => {
    it("isGuid accepte un GUID canonique et rejette le reste", () => {
        expect(isGuid("c648c73b-fa1d-f111-8341-6045bdde7f5d")).toBe(true);
        expect(isGuid("a96ba763-2cf7-7e31-cb44-026a8a01cb1e")).toBe(true);
        expect(isGuid("pas-un-guid")).toBe(false);
        expect(isGuid("c648c73bfa1df11183416045bdde7f5d")).toBe(false);
        // robustesse runtime : les gardes reçoivent du JSON arbitraire
        expect(isGuid(42 as unknown as string)).toBe(false);
        expect(isGuid(undefined as unknown as string)).toBe(false);
        expect(isGuid("")).toBe(false);
    });

    it("isNonEmptyString rejette vide, espaces seuls et non-chaînes", () => {
        expect(isNonEmptyString("ok")).toBe(true);
        expect(isNonEmptyString("")).toBe(false);
        expect(isNonEmptyString("   ")).toBe(false);
        expect(isNonEmptyString(0)).toBe(false);
        expect(isNonEmptyString(null)).toBe(false);
    });

    it("isIntegerInRange borne strictement et rejette non-nombres", () => {
        expect(isIntegerInRange(1, 1, 512)).toBe(true);
        expect(isIntegerInRange(512, 1, 512)).toBe(true);
        expect(isIntegerInRange(0, 1, 512)).toBe(false);
        expect(isIntegerInRange(513, 1, 512)).toBe(false);
        expect(isIntegerInRange("200", 100, 599)).toBe(false);
        expect(isIntegerInRange(200.5, 100, 599)).toBe(false);
    });

    it("isOneOf n'accepte qu'une valeur de la liste", () => {
        const frequencies = ["Second", "Minute", "Hour"] as const;
        expect(isOneOf("Minute", frequencies)).toBe(true);
        expect(isOneOf("Year", frequencies)).toBe(false);
        expect(isOneOf(undefined, frequencies)).toBe(false);
    });
});

describe("core/fields — require* (rejets obligatoires, D6)", () => {
    it("requireStringField rejette champ manquant, vide et non-chaîne", () => {
        expect(() => requireStringField(undefined, "workflowId", "child1")).toThrow(/workflowId/);
        expect(() => requireStringField("", "workflowId", "child1")).toThrow();
        expect(() => requireStringField(42, "workflowId", "child1")).toThrow();
        expect(requireStringField("ok", "workflowId", "child1")).toBe("ok");
    });

    it("requireValueField rejette un champ absent", () => {
        expect(() => requireValueField(undefined, "value", "compose1")).toThrow(/value/);
    });

    it("requireRecordField rejette les non-objets et les tableaux", () => {
        expect(() => requireRecordField("nope", "recurrence", "trigger")).toThrow();
        expect(() => requireRecordField([1, 2], "recurrence", "trigger")).toThrow();
        expect(requireRecordField({ a: 1 }, "recurrence", "trigger")).toEqual({ a: 1 });
    });
});
