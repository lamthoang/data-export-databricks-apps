/**
 * Manages OAuth token generation and caching for Databricks service principal auth.
 *
 * Uses the workspace-level OIDC token endpoint with client_credentials grant.
 * Tokens are cached in memory and refreshed 5 minutes before expiry.
 *
 * Required env vars (auto-injected by Databricks Apps runtime):
 *   DATABRICKS_HOST, DATABRICKS_CLIENT_ID, DATABRICKS_CLIENT_SECRET
 */

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function getDatabricksHost(): string {
  let host = process.env.DATABRICKS_HOST;
  if (!host) throw new Error("DATABRICKS_HOST is not set");
  host = host.replace(/\/+$/, "");
  if (!host.startsWith("https://") && !host.startsWith("http://")) {
    host = `https://${host}`;
  }
  return host;
}

export async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const host = getDatabricksHost();
  const clientId = process.env.DATABRICKS_CLIENT_ID;
  const clientSecret = process.env.DATABRICKS_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing DATABRICKS_CLIENT_ID or DATABRICKS_CLIENT_SECRET"
    );
  }

  const tokenUrl = `${host}/oidc/v1/token`;
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString(
    "base64"
  );

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=all-apis",
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `OAuth token request failed (${response.status}): ${body}`
    );
  }

  const data: TokenResponse = await response.json();

  const bufferSeconds = 300;
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - bufferSeconds) * 1000,
  };

  return data.access_token;
}
