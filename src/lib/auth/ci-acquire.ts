import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { config } from "../core/config.js";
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

  // The refresh token is ~1.7 KB on one line: any manual copy from a terminal
  // wraps it and corrupts it (AADSTS9002313 on exchange). Never print the raw
  // value: set the secret through the GitHub API when gh is available, fall
  // back to the clipboard otherwise.
  let ghStatus = "gh indisponible";
  const ghVersion = tryCommand("gh --version");
  if (ghVersion) {
    const ghToken = tryCommand("git credential fill <<< $'protocol=https\\nhost=github.com\\n' | grep '^password=' | cut -d= -f2-");
    if (ghToken) {
      const setResult = (value: string, name: string): boolean => {
        try {
          execSync(`gh secret set ${name} --repo Mamoru-fr/PowerPlatform-Operator --body -`, {
            input: value,
            env: { ...process.env, GH_TOKEN: ghToken },
            stdio: "ignore",
          });
          return true;
        } catch {
          return false;
        }
      };
      const refreshSet = setResult(tokens.refresh_token, "OPERATOR_REFRESH_TOKEN");
      setResult(clientId, "OPERATOR_CI_CLIENT_ID");
      setResult(tenantId, "AZURE_TENANT_ID");
      ghStatus = refreshSet ? "secrets mis à jour directement via gh (aucune copie manuelle)" : "échec de gh secret set — voir presse-papier";
    } else {
      ghStatus = "identifiants GitHub introuvables — voir presse-papier";
    }
  }

  console.log(`=== Secrets GitHub — ${ghStatus} ===`);
  if (!ghStatus.startsWith("secrets mis à jour")) {
    const copied = pbcopy(tokens.refresh_token);
    console.log("OPERATOR_REFRESH_TOKEN :");
    console.log(copied
      ? `  dans le presse-papier (⌘V) — aperçu ${tokens.refresh_token.slice(0, 24)}…${tokens.refresh_token.slice(-12)}`
      : `  ⚠ copie impossible — ${tokens.refresh_token.slice(0, 24)}…`);
    console.log(`OPERATOR_CI_CLIENT_ID : ${clientId}`);
    console.log(`AZURE_TENANT_ID       : ${tenantId}`);
  }
  console.log("");
  console.log("Note : refresh token inutilisé expire (~90 jours, politique du tenant) — relancer ce script pour le renouveler.");
  console.log("Rien n'est écrit sur disque (décision D7).");
}

function tryCommand(command: string): string | null {
  try {
    return execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

void main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
