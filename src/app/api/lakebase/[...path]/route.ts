/**
 * Catch-all API proxy that forwards requests to the Lakebase Data API.
 *
 * Paths map 1:1:
 *   GET  /api/lakebase/public/clients  ->  GET  $LAKEBASE_API_URL/public/clients
 *   POST /api/lakebase/public/clients  ->  POST $LAKEBASE_API_URL/public/clients
 *
 * The route injects a Databricks OAuth bearer token automatically.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAccessToken } from "@/lib/databricks-auth";
import { getConfig } from "@/lib/config";

function getLakebaseApiUrl(): string {
  const url = getConfig().lakebaseApiUrl;
  if (!url) throw new Error("lakebase_api_url is not set in config.yml");
  return url.replace(/\/+$/, "");
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxyRequest(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  let apiUrl: string;
  try {
    apiUrl = getLakebaseApiUrl();
  } catch {
    return NextResponse.json(
      {
        error: "LAKEBASE_API_URL is not configured",
        hint: "Set the LAKEBASE_API_URL environment variable to your Lakebase Data API endpoint.",
      },
      { status: 500 }
    );
  }

  let token: string;
  try {
    token = await getAccessToken();
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to obtain Databricks OAuth token",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 502 }
    );
  }

  const { path } = await context.params;
  const pathStr = path.join("/");
  const search = request.nextUrl.searchParams.toString();
  const targetUrl = `${apiUrl}/${pathStr}${search ? `?${search}` : ""}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  const forwardHeaders = [
    "content-type",
    "prefer",
    "accept",
    "range",
  ] as const;
  for (const h of forwardHeaders) {
    const value = request.headers.get(h);
    if (value) headers[h] = value;
  }

  let body: string | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.text();
  }

  const start = performance.now();

  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body,
  });

  const durationMs = Math.round(performance.now() - start);

  const responseBody = await upstream.text();
  const responseHeaders = new Headers();

  const passthroughHeaders = [
    "content-type",
    "content-range",
    "x-total-count",
    "preference-applied",
  ] as const;
  for (const h of passthroughHeaders) {
    const value = upstream.headers.get(h);
    if (value) responseHeaders.set(h, value);
  }

  responseHeaders.set("x-query-duration-ms", String(durationMs));

  return new NextResponse(responseBody, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(req: NextRequest, ctx: RouteContext) {
  return proxyRequest(req, ctx);
}
export async function POST(req: NextRequest, ctx: RouteContext) {
  return proxyRequest(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  return proxyRequest(req, ctx);
}
export async function PUT(req: NextRequest, ctx: RouteContext) {
  return proxyRequest(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  return proxyRequest(req, ctx);
}
