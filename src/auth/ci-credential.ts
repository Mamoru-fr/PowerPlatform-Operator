import type { AccessToken, TokenCredential } from "@azure/identity";

/**
 * CI delegated credential (decision D7, OPS1): GitHub Actions provides the
 * account's refresh token as an execution-time secret; every execution
 * exchanges it for a fresh access token. Nothing is persisted on disk and
 * the refresh token never leaves the process memory.
 *
 * Acquired once per human by `scripts/ci-auth-acquire.sh` (device code flow,
 * the user selects the account) and stored in GitHub repository secrets.
 */

const ENV_REFRESH_TOKEN = "OPERATOR_REFRESH_TOKEN";
const ENV_CLIENT_ID = "OPERATOR_CI_CLIENT_ID";
const ENV_TENANT_ID = "AZURE_TENANT_ID";
const ENV_KEYS = [ENV_REFRESH_TOKEN, ENV_CLIENT_ID, ENV_TENANT_ID];

export const CI_DEFAULT_CLIENT_ID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46"; // Azure CLI public client

export type CiCredentialMode = "absent" | "incomplete" | "delegated-ci";

export interface CiCredentialEnvironment {
  mode: CiCredentialMode;
  missingKeys: string[];
  clientId?: string;
  tenantId?: string;
  /** never contains the token itself */
}

/**
 * Secrets pasted from a terminal often arrive wrapped: the 1657-char refresh
 * token acquires embedded newlines/spaces and the OAuth exchange fails with
 * AADSTS9002313 "malformed". Secret values never legitimately contain
 * whitespace — strip it all.
 */
export function sanitizeSecret(value: string): string {
  return value.replace(/\s+/g, "");
}

function readEnvironment(): { refreshToken?: string; clientId?: string; tenantId?: string } {
  const refreshToken = process.env[ENV_REFRESH_TOKEN];
  const clientId = process.env[ENV_CLIENT_ID];
  const tenantId = process.env[ENV_TENANT_ID];
  return {
    refreshToken: refreshToken ? sanitizeSecret(refreshToken) : undefined,
    clientId: clientId ? sanitizeSecret(clientId) : undefined,
    tenantId: tenantId ? sanitizeSecret(tenantId) : undefined,
  };
}

export function describeCiCredentialEnvironment(): CiCredentialEnvironment {
  const { refreshToken, clientId, tenantId } = readEnvironment();
  const present = [refreshToken, clientId, tenantId].filter(Boolean).length;
  const mode: CiCredentialMode = present === 0 ? "absent" : present === ENV_KEYS.length ? "delegated-ci" : "incomplete";
  const missingKeys = [
    !refreshToken ? ENV_REFRESH_TOKEN : undefined,
    !clientId ? ENV_CLIENT_ID : undefined,
    !tenantId ? ENV_TENANT_ID : undefined,
  ].filter((key): key is string => key !== undefined);
  return { mode, missingKeys, clientId, tenantId };
}

interface OAuthTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

export class RefreshTokenCredential implements TokenCredential {
  // in-memory rotation only — the new refresh token never touches disk
  private currentRefreshToken: string;

  constructor(
    private readonly clientId: string,
    private readonly tenantId: string,
    refreshToken: string,
    private readonly tokenEndpointOverride?: string,
  ) {
    this.currentRefreshToken = refreshToken;
    this.tokenEndpoint = tokenEndpointOverride ?? `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  }

  private readonly tokenEndpoint: string;

  async getToken(scope: string): Promise<AccessToken> {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: this.clientId,
      refresh_token: this.currentRefreshToken,
      scope,
    });
    const response = await fetch(this.tokenEndpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const data = (await response.json()) as OAuthTokenResponse;
    if (!data.access_token) {
      throw new Error(
        `CI_AUTH_TOKEN_EXCHANGE_FAILED: ${data.error ?? "unknown"} — ${data.error_description ?? "no details"}. ` +
          "The refresh token may have expired or been revoked: run scripts/ci-auth-acquire.sh again and update the GitHub secret.",
      );
    }
    if (data.refresh_token) {
      this.currentRefreshToken = data.refresh_token;
    }
    const expiresInSeconds = data.expires_in ?? 3600;
    return { token: data.access_token, expiresOnTimestamp: Date.now() + expiresInSeconds * 1000 };
  }
}

/** Returns the delegated CI credential, or null when the env is not a CI run. */
export function resolveCiCredential(): TokenCredential | null {
  const described = describeCiCredentialEnvironment();
  if (described.mode !== "delegated-ci") {
    return null;
  }
  const { refreshToken } = readEnvironment();
  return new RefreshTokenCredential(described.clientId!, described.tenantId!, refreshToken!);
}
