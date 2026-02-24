/**
 * Fetches distinct values for a column via the distinct_values() RPC function.
 * Runs SELECT DISTINCT server-side in Lakebase.
 *
 * Query params:
 *   table  - table name (required)
 *   column - column name (required)
 *   search - optional ilike search term
 */

import { NextRequest, NextResponse } from "next/server";
import { getAccessToken } from "@/lib/databricks-auth";
import { getConfig } from "@/lib/config";

export async function GET(request: NextRequest) {
  const cfg = getConfig();
  const apiUrl = cfg.lakebaseApiUrl.replace(/\/+$/, "");
  const schema = cfg.lakebaseSchema;

  const table = request.nextUrl.searchParams.get("table");
  const column = request.nextUrl.searchParams.get("column");
  const search = request.nextUrl.searchParams.get("search") || "";

  if (!apiUrl || !table || !column) {
    return NextResponse.json({ values: [] }, { status: 200 });
  }

  let token: string;
  try {
    token = await getAccessToken();
  } catch {
    return NextResponse.json({ values: [] });
  }

  try {
    const res = await fetch(`${apiUrl}/${schema}/rpc/distinct_values`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_table: table,
        p_column: column,
        p_search: search,
        p_limit: 200,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      return NextResponse.json({ values: [], error: body });
    }

    const rows: { val: string }[] = await res.json();
    return NextResponse.json({ values: rows.map((r) => r.val).filter(Boolean) });
  } catch (err) {
    return NextResponse.json({
      values: [],
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
