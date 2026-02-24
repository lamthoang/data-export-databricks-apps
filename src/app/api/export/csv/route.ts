/**
 * CSV export API – direct Postgres COPY TO STDOUT.
 */

import { NextRequest } from "next/server";
import { createPgClient } from "@/lib/lakebase-pg";
import { to as copyTo } from "pg-copy-streams";

type Filter = { col: string; op: string; val: string };

function parseParams(request: NextRequest) {
  const schema = request.nextUrl.searchParams.get("schema") || "default";
  const table = request.nextUrl.searchParams.get("table");
  const order = request.nextUrl.searchParams.get("order");
  const filtersParam = request.nextUrl.searchParams.get("filters");
  const columnsParam = request.nextUrl.searchParams.get("columns");

  let filters: Filter[] = [];
  let columns: string[] = [];
  try {
    filters = filtersParam ? JSON.parse(filtersParam) : [];
    columns = columnsParam ? JSON.parse(columnsParam) : [];
  } catch {
    /* ignored – will use empty arrays */
  }

  return { schema, table, order, filters, columns };
}

export async function GET(request: NextRequest) {
  const { schema, table, order, filters, columns } = parseParams(request);

  if (!table) {
    return new Response(
      JSON.stringify({ error: "Missing required parameter: table" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  return exportViaPg(schema, table, columns, filters, order);
}

// ── Fast path: COPY TO STDOUT ───────────────────────────

const OP_MAP: Record<string, string> = {
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "LIKE",
  ilike: "ILIKE",
};

function buildCopyQuery(
  escapeId: (s: string) => string,
  escapeLit: (s: string) => string,
  schema: string,
  table: string,
  columns: string[],
  filters: Filter[],
  order: string | null
): string {
  const colList =
    columns.length > 0 ? columns.map((c) => escapeId(c)).join(", ") : "*";

  let where = "";
  if (filters.length > 0) {
    const conds = filters.map((f) => {
      const col = escapeId(f.col);
      if (f.op === "is") {
        const v = f.val.toLowerCase();
        if (v === "null") return `${col} IS NULL`;
        if (v === "true") return `${col} IS TRUE`;
        if (v === "false") return `${col} IS FALSE`;
        return `${col} IS NULL`;
      }
      if (f.op === "in") {
        const vals = f.val
          .split(",")
          .map((v) => escapeLit(v.trim()))
          .join(", ");
        return `${col} IN (${vals})`;
      }
      const sqlOp = OP_MAP[f.op] || "=";
      return `${col} ${sqlOp} ${escapeLit(f.val)}`;
    });
    where = ` WHERE ${conds.join(" AND ")}`;
  }

  let orderBy = "";
  if (order) {
    const [col, dir] = order.split(".");
    if (col) {
      orderBy = ` ORDER BY ${escapeId(col)} ${dir === "desc" ? "DESC" : "ASC"}`;
    }
  }

  return `COPY (SELECT ${colList} FROM ${escapeId(schema)}.${escapeId(table)}${where}${orderBy}) TO STDOUT WITH CSV HEADER`;
}

async function exportViaPg(
  schema: string,
  table: string,
  columns: string[],
  filters: Filter[],
  order: string | null
): Promise<Response> {
  const startTotal = performance.now();
  const client = await createPgClient();
  const connectMs = Math.round(performance.now() - startTotal);

  const sql = buildCopyQuery(
    (s) => client.escapeIdentifier(s),
    (s) => client.escapeLiteral(s),
    schema,
    table,
    columns,
    filters,
    order
  );

  const startQuery = performance.now();
  const pgStream = client.query(copyTo(sql));
  let bytes = 0;

  const webStream = new ReadableStream({
    start(controller) {
      pgStream.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        controller.enqueue(new Uint8Array(chunk));
      });
      pgStream.on("end", () => {
        const queryMs = Math.round(performance.now() - startQuery);
        const totalMs = Math.round(performance.now() - startTotal);
        console.log(
          `[export] ${schema}.${table} — connect: ${connectMs}ms, query+stream: ${queryMs}ms, total: ${totalMs}ms, size: ${(bytes / 1024 / 1024).toFixed(2)}MB`
        );
        controller.close();
        client.end();
      });
      pgStream.on("error", (err: Error) => {
        controller.error(err);
        client.end();
      });
    },
    cancel() {
      pgStream.destroy();
      client.end();
    },
  });

  return new Response(webStream, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${table}.csv"`,
      "X-Export-Connect-Ms": String(connectMs),
    },
  });
}

