import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fakeReference = "example_sharedcommondataserviceforapps";
const shellHarness = `
npm() {
    printf 'CALL %s %s %s\\n' "$2" "$IR_FILE" "$DATAVERSE_CONNECTION_REFERENCE_NAME"
    if [[ "$IR_FILE" == *delete-rejected.json ]]; then
        case "$DELETE_MODE" in
            rejected) printf 'CRITICAL_BRICK_DISABLED\\n'; return 1 ;;
            wrong-error) printf 'unexpected error\\n'; return 1 ;;
            success) return 0 ;;
        esac
    fi
}
export -f npm
exec bash scripts/dataverse-regression.sh "$@"
`;

function runShell(args: string[] = [], deleteMode = "rejected") {
    return spawnSync("bash", ["-c", shellHarness, "wrapper-test", ...args], {
        encoding: "utf8",
        env: { ...process.env, DELETE_MODE: deleteMode },
    });
}

describe.skipIf(process.platform === "win32")("offline Dataverse Bash wrapper", () => {
    it("uses a fictional default", () => {
        const shell = runShell();
        expect(shell.status).toBe(0);
        expect(shell.stdout).toContain(` ${fakeReference}\n`);
    });

    it("forwards an override through each offline compiler step", () => {
        const result = runShell(["--connection-reference-name", "example_override"]);
        expect(result.status).toBe(0);
        const calls = result.stdout.split("\n").filter((line) => line.startsWith("CALL "));
        expect(calls).toHaveLength(7);
        expect(calls.every((line) => line.endsWith(" example_override"))).toBe(true);
        expect(calls.map((line) => line.split(" ")[1])).toEqual([
            "compile:validate", "compile:build", "compile:roundtrip",
            "compile:validate", "compile:build", "compile:roundtrip", "compile:validate",
        ]);
        expect(result.stdout).toContain("PASS: Delete Row is explicitly rejected.");
    });

    it.each(["wrong-error", "success"])("rejects an invalid delete result: %s", (mode) => {
        const result = runShell([], mode);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain("ERROR: Delete Row");
    });

    it("rejects an option without its value", () => {
        const result = runShell(["-c"]);
        expect(result.status).toBe(2);
        expect(result.stderr).toContain("Missing value");
    });

});

describe("offline Dataverse PowerShell wrapper", () => {
    it("keeps the fictional default, override, compiler steps and rejection checks wired", () => {
        const script = readFileSync("scripts/dataverse-regression.ps1", "utf8");
        expect(script).toContain(`[string]$ConnectionReferenceName = "${fakeReference}"`);
        expect(script).toContain("$env:DATAVERSE_CONNECTION_REFERENCE_NAME = $ConnectionReferenceName");
        for (const command of ["compile:validate", "compile:build", "compile:roundtrip"]) {
            expect(script).toContain(`& npm.cmd run ${command}`);
        }
        expect(script).toContain("if ($exitCode -eq 0)");
        expect(script).toContain('$text -notmatch "CRITICAL_BRICK_DISABLED"');
    });
});
