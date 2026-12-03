import { isGuid, isIntegerInRange, isNonEmptyString, isOneOf, requireRecordField, requireStringField, requireValueField } from "./fields.js";

/**
 * Regression for the Jupiter core utility brick (src/core/fields.ts):
 * every format predicate and required-field helper shared by ALL bricks.
 * Pure local, no network.
 */

function expect(condition: unknown, message: string): void {
    if (!condition) {
        throw new Error(`Assertion failed: ${message}`);
    }
}

function expectThrow(fn: () => unknown, messagePart: string, label: string): void {
    try {
        fn();
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes(messagePart)) {
            throw new Error(`${label}: expected error containing '${messagePart}', got '${message}'.`, { cause: error });
        }
        return;
    }
    throw new Error(`${label}: expected an error containing '${messagePart}', but none was thrown.`);
}

// --- isGuid (re-exported from identifiers.ts, single source) --------------
expect(isGuid("00000000-0000-4000-8000-000000000005"), "isGuid accepts a lowercase GUID");
expect(isGuid("00000000-0000-4000-8000-000000000004"), "isGuid accepts an uppercase GUID");
expect(!isGuid("pas-un-guid"), "isGuid rejects garbage");
expect(!isGuid("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee"), "isGuid rejects a truncated GUID");
expect(!isGuid(""), "isGuid rejects empty string");

// --- isNonEmptyString ------------------------------------------------------
expect(isNonEmptyString("abc"), "isNonEmptyString accepts text");
expect(!isNonEmptyString(""), "isNonEmptyString rejects empty");
expect(!isNonEmptyString("   "), "isNonEmptyString rejects whitespace-only");
expect(!isNonEmptyString(5), "isNonEmptyString rejects non-string");
expect(!isNonEmptyString(undefined), "isNonEmptyString rejects undefined");

// --- isOneOf ---------------------------------------------------------------
const FREQUENCIES = ["Second", "Minute", "Hour", "Day", "Week", "Month"] as const;
expect(isOneOf("Day", FREQUENCIES), "isOneOf accepts a listed value");
expect(!isOneOf("day", FREQUENCIES), "isOneOf is case-sensitive (Power Automate frequencies are PascalCase)");
expect(!isOneOf("Year", FREQUENCIES), "isOneOf rejects unlisted values");
expect(!isOneOf(5, FREQUENCIES), "isOneOf rejects non-strings");
expect(!isOneOf(undefined, FREQUENCIES), "isOneOf rejects undefined");

// --- isIntegerInRange ------------------------------------------------------
expect(isIntegerInRange(200, 100, 599), "200 is a valid HTTP status code");
expect(isIntegerInRange(100, 100, 599), "lower bound inclusive");
expect(isIntegerInRange(599, 100, 599), "upper bound inclusive");
expect(!isIntegerInRange(99, 100, 599), "below range rejected");
expect(!isIntegerInRange(600, 100, 599), "above range rejected");
expect(!isIntegerInRange(200.5, 100, 599), "non-integer rejected");
expect(!isIntegerInRange("200", 100, 599), "numeric string rejected (strict)");
expect(!isIntegerInRange(Number.NaN, 100, 599), "NaN rejected");

// --- requireStringField ----------------------------------------------------
expect(requireStringField("demo_request", "table", "node1") === "demo_request", "requireStringField returns the value");
expectThrow(() => requireStringField("", "table", "node1"), "requires non-empty string config.table", "requireStringField empty");
expectThrow(() => requireStringField(42, "table", "node1"), "requires non-empty string config.table", "requireStringField non-string");
expectThrow(
    () => requireStringField("", "table", "node1", "Dataverse node"),
    "Dataverse node 'node1' requires non-empty string config.table",
    "requireStringField custom kind keeps legacy message",
);

// --- requireValueField -----------------------------------------------------
expect(requireValueField(false, "flag", "n") === false, "requireValueField keeps falsy-but-present values like false");
expectThrow(() => requireValueField(undefined, "rowId", "n"), "requires config.rowId", "requireValueField undefined");
expectThrow(() => requireValueField("", "rowId", "n"), "requires config.rowId", "requireValueField empty string");

// --- requireRecordField ----------------------------------------------------
const record = requireRecordField({ a: 1 }, "body", "n");
expect(record.a === 1, "requireRecordField returns the object");
expectThrow(() => requireRecordField([1], "body", "n"), "requires object config.body", "requireRecordField array");
expectThrow(() => requireRecordField(null, "body", "n"), "requires object config.body", "requireRecordField null");

console.log("PASS: core fields utility brick (predicates + required-field helpers)");
