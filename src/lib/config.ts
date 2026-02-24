/**
 * Reads config.yml at runtime. Falls back to env vars for
 * values not in the file (e.g. DATABRICKS_HOST injected by the runtime).
 */

import { readFileSync } from "fs";
import { join } from "path";

interface AppConfig {
  lakebaseApiUrl: string;
  lakebaseSchema: string;
  pgHost: string;
  pgDatabase: string;
  pgSslmode: string;
  genieSpaceId: string;
}

let cached: AppConfig | null = null;

function parseYaml(text: string): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(\w+):\s*"?([^"]*)"?\s*$/);
    if (match) obj[match[1]] = match[2];
  }
  return obj;
}

export function getConfig(): AppConfig {
  if (cached) return cached;

  let raw: Record<string, string> = {};
  try {
    const path = join(process.cwd(), "config.yml");
    raw = parseYaml(readFileSync(path, "utf8"));
  } catch {
    // config.yml not found -- fall back to env vars only
  }

  cached = {
    lakebaseApiUrl:
      raw.lakebase_api_url ||
      process.env.LAKEBASE_API_URL ||
      "",
    lakebaseSchema:
      raw.lakebase_schema ||
      process.env.LAKEBASE_SCHEMA ||
      "default",
    pgHost:
      raw.pg_host ||
      process.env.PGHOST ||
      "",
    pgDatabase:
      raw.pg_database ||
      process.env.PGDATABASE ||
      "",
    pgSslmode:
      raw.pg_sslmode ||
      process.env.PGSSLMODE ||
      "require",
    genieSpaceId:
      raw.genie_space_id ||
      process.env.GENIE_SPACE_ID ||
      "",
  };

  return cached;
}
