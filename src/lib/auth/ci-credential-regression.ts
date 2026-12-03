import { resolveCredential } from "./identity.js";
import { describeCiCredentialEnvironment, sanitizeSecret } from "./ci-credential.js";
import type { TokenCredential } from "@azure/identity";

/**
 * A-CI — delegated CI credential (epic Phase 0, OPS1 pre-requisite).
 *
 * GitHub Actions provides its secrets as environment variables at execution
 * time; the credential is built PER EXECUTION from them (decision D7: never
 * on disk). Pure local wiring test — no network.
 */

function expect(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

const ENV_KEYS = ["OPERATOR_REFRESH_TOKEN", "OPERATOR_CI_CLIENT_ID", "AZURE_TENANT_ID"] as const;

function withEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>, fn: () => void): void {
  const saved: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    if (values[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = values[key];
    }
  }
  try {
    fn();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  }
}

// --- no CI env -> direct interactive mode (unchanged behavior) ------------
withEnv({}, () => {
  expect(describeCiCredentialEnvironment().mode === "absent", "no CI env -> mode absent");
  const credential: TokenCredential = resolveCredential();
  expect(credential !== undefined, "resolveCredential falls back to the interactive browser credential");
});

// --- partial env -> mode incomplete, never a broken half credential -------
withEnv({ OPERATOR_REFRESH_TOKEN: "r1", AZURE_TENANT_ID: "t1" }, () => {
  expect(describeCiCredentialEnvironment().mode === "incomplete", "missing client id -> incomplete");
});

// --- full env -> delegated CI credential, resolved per call ---------------
withEnv(
  {
    OPERATOR_REFRESH_TOKEN: "the-refresh-token",
    OPERATOR_CI_CLIENT_ID: "04b07795-8ddb-461a-bbee-02f9e1bf7b46",
    AZURE_TENANT_ID: "00000000-0000-4000-8000-000000000005",
  },
  () => {
    const described = describeCiCredentialEnvironment();
    expect(described.mode === "delegated-ci", `full CI env -> delegated-ci, got '${described.mode}'`);
    const credential = resolveCredential();
    expect(credential !== undefined, "a credential is resolved");
    // two resolutions in the same process build two independent credentials
    // (per-execution freshness, D7) — resolveCredential is called per run.
    expect(resolveCredential() !== credential, "each resolution returns a fresh credential instance");
    // the refresh token never leaks into the description
    expect(!JSON.stringify(described).includes("the-refresh-token"), "the description must never contain the secret");
  },
);

// --- pasted-token resilience: terminal wrapping corrupts long secrets ------
// A 1657-char token copied from a terminal often arrives with embedded
// newlines/spaces (AADSTS9002313 "malformed"). All whitespace must be
// stripped before the exchange.
expect(sanitizeSecret("abc\r\n  def\tghi ") === "abcdefghi", "sanitizeSecret removes every whitespace character");
withEnv(
  {
    OPERATOR_REFRESH_TOKEN: "the\r\n refresh\ttoken",
    OPERATOR_CI_CLIENT_ID: "04b07795-8ddb-461a-bbee-02f9e1bf7b46",
    AZURE_TENANT_ID: "00000000-0000-4000-8000-000000000005",
  },
  () => {
    expect(describeCiCredentialEnvironment().mode === "delegated-ci", "whitespace-wrapped token still resolves as delegated-ci");
  },
);

console.log("PASS: CI credential wiring — delegated mode from environment, pasted-token whitespace resilience, secret never exposed");
