import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { config } from "../config.js";
import { decodeAccessTokenClaims } from "./identity.js";
import { CI_DEFAULT_CLIENT_ID } from "./ci-credential.js";

/**
 * CI auth acquisition (decision D7).
 *
 * Authorization-code flow with PKCE on a local loopback redirect — the same
 * browser channel as the interactive mode (Azure CLI public client,
 * http://localhost:8400). The user selects the account in the browser;
 * the script prints the values to copy into GitHub repository secrets.
 * Nothing is written to disk: secrets live only in this console output and
 * in GitHub encrypted secrets.
 */

interface OAuthTokenResponse {
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

function base64url(value: Buffer): string {
  return value.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** macOS clipboard: returns true when the value reached the clipboard. */
function pbcopy(value: string): boolean {
  try {
    execSync(`printf '%s' '${value.replace(/'/g, "")}' | pbcopy`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const clientId = CI_DEFAULT_CLIENT_ID;
  const redirectPort = 8400;
  const redirectUri = `http://localhost:${redirectPort}`;
  const resource = config.baseUrl.replace(/\/$/, "");
  const scope = `${resource}/.default offline_access openid profile`;
  const base = "https://login.microsoftonline.com/organizations/oauth2/v2.0";

  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const state = base64url(randomBytes(16));

  const authorizeQuery = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: scope,
    state: state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const authorizeUrl = `${base}/authorize?${authorizeQuery}`;

  console.log("=== Acquisition du credential CI (décision D7) ===");
  console.log("");
  console.log(`1. Le navigateur va s'ouvrir sur : ${authorizeUrl.toString()}`);
  console.log("2. Sélectionne le compte à utiliser pour la CI.");
  console.log("");
  console.log("En attente de l'authentification…");
  execSync(`open "${authorizeUrl.toString()}"`, { stdio: "ignore" });

  const authorization = await new Promise<URLSearchParams>((resolve, reject) => {
    const server = createServer((request, response) => {
      const incoming = new URL(request.url ?? "/", `http://localhost:${redirectPort}`);
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(
        "<html><body><h2>Operator — authentification reçue.</h2><p>Tu peux fermer cet onglet et retourner au terminal.</p></body></html>",
      );
      server.close(() => resolve(incoming.searchParams));
    });
    server.on("error", reject);
    server.listen(redirectPort, "127.0.0.1");
  });

  const error = authorization.get("error");
  if (error || authorization.get("state") !== state) {
    throw new Error(`Authentification refusée : ${error ?? "état inattendu"} — ${authorization.get("error_description") ?? ""}`);
  }
  const code = authorization.get("code");
  if (!code) {
    throw new Error("Authentification reçue sans code d'autorisation.");
  }

  const tokenResponse = await fetch(`${base}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
  });
  const tokens = (await tokenResponse.json()) as OAuthTokenResponse;
  if (!tokens.access_token || !tokens.refresh_token) {
    throw new Error(`Échange du code impossible : ${tokens.error ?? "réponse sans tokens"} — ${tokens.error_description ?? ""}`);
  }

  const claims = decodeAccessTokenClaims(tokens.access_token);
  const account = typeof claims.preferred_username === "string" ? claims.preferred_username : "inconnu";
  const tenantId = typeof claims.tid === "string" ? claims.tid : "inconnu";

  console.log("");
  console.log("=== Authentifié ===");
  console.log(`Compte : ${account}`);
  console.log(`Tenant : ${tenantId}`);
  console.log(`Ressource : ${resource}`);
  console.log("");
  console.log("=== À copier dans les SECRETS GitHub (Settings → Secrets and variables → Actions) ===");
  console.log("");
  console.log('Secret "OPERATOR_REFRESH_TOKEN" (valeur ci-dessous — ne pas committer, ne pas partager) :');
  console.log(tokens.refresh_token);
  console.log("");
  console.log('Secret "OPERATOR_CI_CLIENT_ID" :');
  console.log(clientId);
  console.log("");
  console.log('Secret "AZURE_TENANT_ID" :');
  console.log(tenantId);
  console.log("");
  console.log("Note : un refresh token inutilisé expire (~90 jours, politique du tenant) — relancer ce script pour le renouveler.");
  console.log("Rien n'a été écrit sur disque (décision D7).");
}

void main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
