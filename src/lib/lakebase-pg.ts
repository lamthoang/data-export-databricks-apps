/**
 * Direct Postgres connection to Lakebase.
 *
 * Auto-discovers the endpoint resource path by listing projects/branches/endpoints
 * and matching the hostname. Then generates a short-lived database credential.
 *
 * Required env vars:
 *   PGHOST     – Lakebase endpoint hostname
 *   PGDATABASE – database name
 *   DATABRICKS_HOST, DATABRICKS_CLIENT_ID, DATABRICKS_CLIENT_SECRET (for auth)
 */

import { Client } from "pg";
import { getAccessToken } from "./databricks-auth";
import { getConfig } from "./config";

let cachedCredential: { token: string; expiresAt: number } | null = null;
let cachedEndpointPath: string | null = null;

function getDatabricksHost(): string {
  let host = process.env.DATABRICKS_HOST;
  if (!host) throw new Error("DATABRICKS_HOST is not set");
  host = host.replace(/\/+$/, "");
  if (!host.startsWith("https://")) host = `https://${host}`;
  return host;
}

async function discoverEndpointPath(
  workspaceHost: string,
  token: string
): Promise<string> {
  if (cachedEndpointPath) return cachedEndpointPath;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };

  // List projects
  const projRes = await fetch(
    `${workspaceHost}/api/2.0/postgres/projects`,
    { headers }
  );
  if (!projRes.ok) {
    const body = await projRes.text();
    throw new Error(`Failed to list projects (${projRes.status}): ${body}`);
  }
  const projData = await projRes.json();
  const projects: { name: string }[] = projData.projects || [];

  if (projects.length === 0) {
    throw new Error("No Lakebase projects found in this workspace");
  }

  // For each project, list branches, then endpoints
  for (const project of projects) {
    const branchRes = await fetch(
      `${workspaceHost}/api/2.0/postgres/${project.name}/branches`,
      { headers }
    );
    if (!branchRes.ok) continue;
    const branchData = await branchRes.json();
    const branches: { name: string }[] = branchData.branches || [];

    for (const branch of branches) {
      const epRes = await fetch(
        `${workspaceHost}/api/2.0/postgres/${branch.name}/endpoints`,
        { headers }
      );
      if (!epRes.ok) continue;
      const epData = await epRes.json();
      const endpoints: { name: string; hostname?: string }[] =
        epData.endpoints || [];

      if (endpoints.length > 0) {
        cachedEndpointPath = endpoints[0].name;
        console.log(`Discovered Lakebase endpoint: ${cachedEndpointPath}`);
        return cachedEndpointPath;
      }
    }
  }

  throw new Error(
    "Could not discover a Lakebase endpoint. Check that your service principal has access to the project."
  );
}

async function getDatabaseCredential(): Promise<string> {
  if (cachedCredential && Date.now() < cachedCredential.expiresAt) {
    return cachedCredential.token;
  }

  const workspaceHost = getDatabricksHost();
  const workspaceToken = await getAccessToken();

  // Use explicit env var if set, otherwise auto-discover
  let endpoint = process.env.LAKEBASE_PG_ENDPOINT;
  if (!endpoint) {
    endpoint = await discoverEndpointPath(workspaceHost, workspaceToken);
  }

  const res = await fetch(`${workspaceHost}/api/2.0/postgres/credentials`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${workspaceToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ endpoint }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `Failed to generate database credential (${res.status}): ${body}`
    );
  }

  const data: { token: string; expire_time: string } = await res.json();

  cachedCredential = {
    token: data.token,
    expiresAt: new Date(data.expire_time).getTime() - 5 * 60 * 1000,
  };

  return data.token;
}

export async function createPgClient(): Promise<Client> {
  const cfg = getConfig();
  const host = cfg.pgHost;
  const database = cfg.pgDatabase;
  const port = parseInt(process.env.PGPORT || "5432", 10);
  const user = process.env.PGUSER || process.env.DATABRICKS_CLIENT_ID;
  const sslmode = cfg.pgSslmode;

  if (!host || !database || !user) {
    throw new Error(
      "Missing PG config. Set pg_host and pg_database in config.yml, and ensure DATABRICKS_CLIENT_ID is available"
    );
  }

  const password = await getDatabaseCredential();

  const client = new Client({
    host,
    port,
    database,
    user,
    password,
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  });

  await client.connect();
  return client;
}
