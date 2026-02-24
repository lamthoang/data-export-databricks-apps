/**
 * Genie API proxy – forwards requests to the Databricks Genie Conversation API.
 *
 * Env: GENIE_SPACE_ID – the Genie space to use.
 *
 * POST actions:
 *   start-conversation  – start a new conversation
 *   create-message      – send a follow-up message in an existing conversation
 *   poll-message         – poll a message's status (GET under the hood)
 *   query-result         – fetch query results for an attachment (GET under the hood)
 */

import { NextRequest, NextResponse } from "next/server";
import { getAccessToken } from "@/lib/databricks-auth";
import { getConfig } from "@/lib/config";

function getDatabricksHost(): string {
  let host = process.env.DATABRICKS_HOST;
  if (!host) throw new Error("DATABRICKS_HOST is not set");
  host = host.replace(/\/+$/, "");
  if (!host.startsWith("https://")) host = `https://${host}`;
  return host;
}

export async function POST(request: NextRequest) {
  const spaceId = getConfig().genieSpaceId;
  if (!spaceId) {
    return NextResponse.json(
      { error: "genie_space_id is not set in config.yml" },
      { status: 500 }
    );
  }

  let token: string;
  try {
    token = await getAccessToken();
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to obtain OAuth token", details: String(err) },
      { status: 502 }
    );
  }

  const body = await request.json();
  const { action } = body;
  const host = getDatabricksHost();
  const base = `${host}/api/2.0/genie/spaces/${spaceId}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  try {
    if (action === "start-conversation") {
      const res = await fetch(`${base}/start-conversation`, {
        method: "POST",
        headers,
        body: JSON.stringify({ content: body.content }),
      });
      const data = await res.json();
      console.log("[genie] start-conversation:", JSON.stringify(data, null, 2));
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    if (action === "create-message") {
      const { conversationId, content } = body;
      const res = await fetch(
        `${base}/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ content }),
        }
      );
      const data = await res.json();
      console.log("[genie] create-message:", JSON.stringify(data, null, 2));
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    if (action === "poll-message") {
      const { conversationId, messageId } = body;
      const res = await fetch(
        `${base}/conversations/${conversationId}/messages/${messageId}`,
        { headers }
      );
      const data = await res.json();
      console.log("[genie] poll:", data.status, data.attachments ? `${data.attachments.length} attachments` : "no attachments");
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    if (action === "list-conversations") {
      const res = await fetch(`${base}/conversations`, { headers });
      const data = await res.json();
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    if (action === "list-messages") {
      const { conversationId } = body;
      const res = await fetch(
        `${base}/conversations/${conversationId}/messages`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    if (action === "query-result") {
      const { conversationId, messageId, attachmentId } = body;
      const res = await fetch(
        `${base}/conversations/${conversationId}/messages/${messageId}/attachments/${attachmentId}/query-result`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) return NextResponse.json(data, { status: res.status });
      return NextResponse.json(data);
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: "Genie API request failed", details: String(err) },
      { status: 500 }
    );
  }
}
