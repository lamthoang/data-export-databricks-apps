"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Send,
  Loader2,
  Sparkles,
  TableIcon,
  MessageSquare,
  Plus,
  ArrowLeft,
} from "lucide-react";
import ReactMarkdown from "react-markdown";

interface Message {
  id: string;
  role: "user" | "genie";
  content: string;
  sql?: string;
  status?: "sending" | "polling" | "done" | "error";
  queryResult?: { columns: string[]; rows: unknown[][] } | null;
}

interface GenieConversation {
  id: string;
  title: string;
  created_timestamp: number;
}

interface Props {
  tableName: string;
  schema: string;
}

async function genieApi(action: string, extra: Record<string, unknown> = {}) {
  const res = await fetch("/api/genie", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }),
  });
  return res.json();
}

export default function GenieChat({ tableName, schema }: Props) {
  const [view, setView] = useState<"chat" | "history">("chat");
  const [conversations, setConversations] = useState<GenieConversation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [configured, setConfigured] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  // Reset chat when table changes
  useEffect(() => {
    setConversationId(null);
    setMessages([]);
    setView("chat");
  }, [tableName]);

  const loadConversations = async () => {
    setHistoryLoading(true);
    try {
      const data = await genieApi("list-conversations");
      const convs: GenieConversation[] = (data.conversations || []).sort(
        (a: GenieConversation, b: GenieConversation) =>
          b.created_timestamp - a.created_timestamp
      );
      setConversations(convs);
    } catch {
      setConversations([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadConversation = async (convId: string) => {
    setLoading(true);
    setConversationId(convId);
    setMessages([]);
    setView("chat");

    try {
      const data = await genieApi("list-messages", { conversationId: convId });
      const msgs: Message[] = [];

      for (const m of data.messages || []) {
        if (m.content) {
          msgs.push({
            id: m.id + "-user",
            role: "user",
            content: m.content.replace(/^\[Table: [^\]]*\]\s*/, ""),
            status: "done",
          });
        }

        let text = "";
        let sql: string | undefined;
        if (m.attachments?.length) {
          for (const att of m.attachments) {
            if (att.text?.content) text += att.text.content;
            if (att.query?.query) sql = att.query.query;
          }
        }

        if (text || sql) {
          msgs.push({
            id: m.id + "-genie",
            role: "genie",
            content: text,
            sql,
            status: "done",
          });
        }
      }

      setMessages(msgs);
    } catch {
      setMessages([]);
    } finally {
      setLoading(false);
    }
  };

  const pollMessage = useCallback(
    async (convId: string, msgId: string, userMsgIdx: number) => {
      const maxAttempts = 60;
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const data = await genieApi("poll-message", {
          conversationId: convId,
          messageId: msgId,
        });

        if (data.status === "COMPLETED") {
          let text = "";
          let sql: string | undefined;
          let attachmentId: string | undefined;

          if (data.attachments?.length) {
            for (const att of data.attachments) {
              if (att.text?.content) text += att.text.content;
              if (att.query?.query) {
                sql = att.query.query;
                attachmentId = att.attachment_id;
              }
            }
          }

          if (!text && !sql) text = "(No response from Genie)";

          const genieMsg: Message = {
            id: msgId,
            role: "genie",
            content: text,
            sql,
            status: "done",
          };

          if (attachmentId) {
            try {
              const qrData = await genieApi("query-result", {
                conversationId: convId,
                messageId: msgId,
                attachmentId,
              });
              if (qrData.statement_response?.result) {
                const columns =
                  qrData.statement_response.manifest?.schema?.columns?.map(
                    (c: { name: string }) => c.name
                  ) || [];
                const rows = qrData.statement_response.result.data_array || [];
                genieMsg.queryResult = { columns, rows };
              }
            } catch {
              /* query result fetch failed */
            }
          }

          setMessages((prev) => {
            const next = [...prev];
            next[userMsgIdx] = { ...next[userMsgIdx], status: "done" };
            return [...next, genieMsg];
          });
          return;
        }

        if (data.status === "FAILED" || data.error) {
          setMessages((prev) => {
            const next = [...prev];
            next[userMsgIdx] = { ...next[userMsgIdx], status: "error" };
            return [
              ...next,
              {
                id: msgId + "-err",
                role: "genie" as const,
                content: data.error?.message || "Genie encountered an error.",
                status: "error" as const,
              },
            ];
          });
          return;
        }
      }

      setMessages((prev) => [
        ...prev,
        { id: "timeout", role: "genie", content: "Timed out waiting for Genie.", status: "error" },
      ]);
    },
    []
  );

  const sendMessage = async () => {
    if (!input.trim() || loading) return;

    const contextPrefix = `[Table: ${tableName}] `;
    const fullContent = contextPrefix + input.trim();
    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim(),
      status: "sending",
    };

    setMessages((prev) => [...prev, userMsg]);
    const userMsgIdx = messages.length;
    setInput("");
    setLoading(true);

    try {
      let data;
      if (!conversationId) {
        data = await genieApi("start-conversation", { content: fullContent });
      } else {
        data = await genieApi("create-message", {
          conversationId,
          content: fullContent,
        });
      }

      if (data.error) {
        if (String(data.error).includes("GENIE_SPACE_ID")) setConfigured(false);
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { ...next[next.length - 1], status: "error" };
          return [
            ...next,
            {
              id: "err-" + Date.now(),
              role: "genie" as const,
              content: typeof data.error === "string" ? data.error : JSON.stringify(data.error),
              status: "error" as const,
            },
          ];
        });
        setLoading(false);
        return;
      }

      const convId = data.conversation?.id || conversationId;
      const msgId = data.message?.id || data.id;
      if (!conversationId && convId) setConversationId(convId);

      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { ...next[next.length - 1], status: "polling" };
        return next;
      });

      await pollMessage(convId, msgId, userMsgIdx);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { id: "err-" + Date.now(), role: "genie", content: String(err), status: "error" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!configured) {
    return (
      <div className="border-l w-80 flex flex-col bg-muted/20">
        <div className="p-3 border-b flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Genie</span>
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <p className="text-xs text-muted-foreground text-center">
            Set <code className="bg-muted px-1 rounded">GENIE_SPACE_ID</code> to enable Genie.
          </p>
        </div>
      </div>
    );
  }

  // ── History view ──────────────────────────────────────
  if (view === "history") {
    return (
      <div className="border-l w-80 flex flex-col bg-muted/20">
        <div className="p-3 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">Chat History</span>
          </div>
          <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setView("chat")}>
            <ArrowLeft className="h-3 w-3 mr-1" />
            Back
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {historyLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">No past conversations</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                className={`w-full text-left px-3 py-2.5 hover:bg-accent/50 transition-colors border-b ${
                  c.id === conversationId ? "bg-accent" : ""
                }`}
                onClick={() => loadConversation(c.id)}
              >
                <p className="text-xs font-medium truncate">{c.title}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {new Date(c.created_timestamp).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  // ── Chat view ─────────────────────────────────────────
  return (
    <div className="border-l w-80 flex flex-col bg-muted/20">
      {/* Header */}
      <div className="p-3 border-b flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Ask Genie</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0"
            onClick={() => {
              setConversationId(null);
              setMessages([]);
            }}
            title="New chat"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0"
            onClick={() => {
              setView("history");
              loadConversations();
            }}
            title="Chat history"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Table context */}
      <div className="px-3 py-2 border-b flex items-center gap-1.5">
        <TableIcon className="h-3 w-3 text-muted-foreground" />
        <span className="text-[11px] text-muted-foreground">
          Context: <strong className="text-foreground">{schema}.{tableName}</strong>
        </span>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {messages.length === 0 && !loading && (
          <div className="text-xs text-muted-foreground text-center py-6 space-y-2">
            <Sparkles className="h-6 w-6 mx-auto opacity-30" />
            <p>Ask Genie about <strong>{tableName}</strong></p>
            <p className="opacity-60">Uses Databricks AI/BI via Unity Catalog</p>
          </div>
        )}
        {loading && messages.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </div>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`text-sm rounded-lg px-3 py-2 ${
              msg.role === "user"
                ? "bg-primary text-primary-foreground ml-6"
                : "bg-muted mr-6"
            }`}
          >
            {msg.content && (
              msg.role === "genie" ? (
                <div className="prose prose-sm dark:prose-invert max-w-none [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_strong]:text-foreground">
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              )
            )}
            {msg.sql && (
              <details className="mt-2">
                <summary className="text-[10px] cursor-pointer text-muted-foreground hover:text-foreground">
                  Show SQL
                </summary>
                <pre className="mt-1 p-2 bg-background rounded text-[10px] overflow-x-auto border">
                  {msg.sql}
                </pre>
              </details>
            )}
            {msg.queryResult && msg.queryResult.rows.length > 0 && (
              <div className="mt-2 overflow-x-auto border rounded">
                <table className="text-xs w-full">
                  <thead>
                    <tr className="border-b bg-background">
                      {msg.queryResult.columns.map((c) => (
                        <th key={c} className="px-2 py-1 text-left font-semibold">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {msg.queryResult.rows.slice(0, 20).map((row, ri) => (
                      <tr key={ri} className="border-b last:border-0">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-2 py-0.5 truncate max-w-[120px]">
                            {cell === null ? (
                              <span className="text-muted-foreground italic">NULL</span>
                            ) : (
                              String(cell)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {msg.queryResult.rows.length > 20 && (
                  <p className="text-[10px] text-muted-foreground text-center py-1">
                    Showing 20 of {msg.queryResult.rows.length} rows
                  </p>
                )}
              </div>
            )}
            {(msg.status === "sending" || msg.status === "polling") && (
              <div className="flex items-center gap-1 mt-1 text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span className="text-[10px]">
                  {msg.status === "sending" ? "Sending..." : "Genie is thinking..."}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Input */}
      <div className="p-2 border-t">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex gap-1.5"
        >
          <Input
            placeholder={`Ask about ${tableName}...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-8 text-xs flex-1"
            disabled={loading}
          />
          <Button
            type="submit"
            size="sm"
            className="h-8 w-8 p-0 shrink-0"
            disabled={loading || !input.trim()}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
