/**
 * Table discovery endpoint.
 *
 * Queries the `table_list` view in the configured schema via the
 * Lakebase Data API. This view reads from information_schema internally.
 */

import { NextResponse } from "next/server";
import { getAccessToken } from "@/lib/databricks-auth";
import { getConfig } from "@/lib/config";

export async function GET() {
  const cfg = getConfig();
  const apiUrl = cfg.lakebaseApiUrl.replace(/\/+$/, "");
  const schema = cfg.lakebaseSchema;

  if (!apiUrl) {
    return NextResponse.json(
      { tables: [], schema, error: "LAKEBASE_API_URL is not configured" },
      { status: 200 }
    );
  }

  let token: string;
  try {
    token = await getAccessToken();
  } catch (err) {
    return NextResponse.json(
      {
        tables: [],
        schema,
        error: `Auth failed: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 200 }
    );
  }

  const url = `${apiUrl}/${schema}/table_list?select=table_name&order=table_name.asc`;

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!response.ok) {
      const body = await response.text();
      return NextResponse.json(
        { tables: [], schema, error: `API ${response.status}: ${body}` },
        { status: 200 }
      );
    }

    const rows: { table_name: string }[] = await response.json();
    const tables = rows
      .map((r) => r.table_name)
      .filter((t) => t && t !== "table_list");

    console.log(`[tables] Discovered ${tables.length} tables:`, tables);
    return NextResponse.json(
      { tables, schema },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        tables: [],
        schema,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 200 }
    );
  }
}
