import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Send, RefreshCw, RotateCcw } from "lucide-react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useApp } from "../context/AppContext";
import { apiRequest, getApiAccessToken, resolveApiUrl } from "../lib/api";
import { toast } from "sonner";

interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

interface Conversation {
  id: string;
  title: string;
  messages?: ConversationMessage[];
}

export function AIAssistant() {
  const { activeOrg } = useApp();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const quickPrompts = [
    "What should I focus on this week?",
    "Am I ready for Series A?",
    "What are my biggest risks right now?",
    "How can I optimize my monthly burn rate?",
  ];

  const { data: conversations = [] } = useQuery({
    queryKey: ["ai", "conversations", activeOrg.id, "cofounder"],
    enabled: !!activeOrg.id,
    queryFn: () =>
      apiRequest<Conversation[]>("/api/v1/ai/conversations?assistantType=cofounder"),
  });

  const activeConversationId = conversationId ?? conversations[0]?.id ?? null;

  useEffect(() => {
    if (!activeConversationId) return;
    let active = true;
    (async () => {
      try {
        const conv = await apiRequest<Conversation>(`/api/v1/ai/conversations/${activeConversationId}`);
        if (active) setMessages(conv.messages ?? []);
      } catch {
        // Ignore if conversation belongs to another org after switch
      }
    })();
    return () => {
      active = false;
    };
  }, [activeConversationId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const reindexMutation = useMutation({
    mutationFn: () => apiRequest<{ chunksIndexed: number }>("/api/v1/ai/rag/reindex", { method: "POST" }),
    onSuccess: (res) => toast.success(`Workspace context synced (${res.chunksIndexed} records)`),
    onError: (err) => toast.error((err as Error).message),
  });

  const handleNewChat = async () => {
    const created = await apiRequest<Conversation>("/api/v1/ai/conversations", {
      method: "POST",
      body: { assistantType: "cofounder", title: `${activeOrg.name} Session` },
    });
    setConversationId(created.id);
    setMessages([]);
    toast.success("Started new conversation");
  };

  const handleSend = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || isStreaming) return;
    setInput("");
    setIsStreaming(true);

    const tempUserId = `tmp-user-${Date.now()}`;
    const tempBotId = `tmp-bot-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: text, createdAt: new Date().toISOString() },
      { id: tempBotId, role: "assistant", content: "", createdAt: new Date().toISOString() },
    ]);

    let targetConvId = activeConversationId;
    try {
      if (!targetConvId) {
        const created = await apiRequest<Conversation>("/api/v1/ai/conversations", {
          method: "POST",
          body: { assistantType: "cofounder", title: `${activeOrg.name} Strategy` },
        });
        targetConvId = created.id;
        setConversationId(created.id);
      }

      const token = getApiAccessToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (activeOrg.id) headers["X-Organization-Id"] = activeOrg.id;

      const res = await fetch(resolveApiUrl(`/api/v1/ai/conversations/${targetConvId}/stream`), {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ content: text }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream unavailable (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let eventName = "message";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const payloadStr = line.slice(5).trim();
            if (!payloadStr) continue;
            try {
              const payload = JSON.parse(payloadStr) as {
                token?: string;
                userMessage?: ConversationMessage;
                assistantMessage?: ConversationMessage;
              };
              if (eventName === "token" && payload.token) {
                const piece = payload.token;
                setMessages((prev) =>
                  prev.map((m) => (m.id === tempBotId ? { ...m, content: m.content + piece } : m)),
                );
              } else if (eventName === "done" && payload.userMessage && payload.assistantMessage) {
                setMessages((prev) =>
                  prev.map((m) => {
                    if (m.id === tempUserId) return payload.userMessage!;
                    if (m.id === tempBotId) return payload.assistantMessage!;
                    return m;
                  }),
                );
              }
            } catch {
              // Ignore partial event payload
            }
          }
        }
      }
    } catch {
      // Graceful fallback to standard POST if streaming is interrupted
      try {
        if (!targetConvId) {
          const created = await apiRequest<Conversation>("/api/v1/ai/conversations", {
            method: "POST",
            body: { assistantType: "cofounder", title: `${activeOrg.name} Strategy` },
          });
          targetConvId = created.id;
          setConversationId(created.id);
        }
        const fallbackRes = await apiRequest<{
          userMessage: ConversationMessage;
          assistantMessage: ConversationMessage;
        }>(`/api/v1/ai/conversations/${targetConvId}/messages`, {
          method: "POST",
          body: { content: text },
        });
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === tempUserId) return fallbackRes.userMessage;
            if (m.id === tempBotId) return fallbackRes.assistantMessage;
            return m;
          }),
        );
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== tempBotId));
        toast.error((err as Error).message);
      }
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="p-4 md:px-8 md:py-4 max-w-[1480px] mx-auto h-[calc(100vh-102px)] min-h-[420px] overflow-hidden flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-shrink-0">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] leading-tight">AI Co-Founder</h1>
          <p className="text-sm text-muted-foreground">
            Answers grounded in your live workspace metrics, tasks, and strategy.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => reindexMutation.mutate()}
            disabled={reindexMutation.isPending}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reindexMutation.isPending ? "animate-spin" : ""}`} />
            Sync context
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleNewChat()} className="h-8 gap-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" />
            New chat
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 p-4 flex flex-col min-h-0 bg-card border-border">
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {messages.length === 0 ? (
              <div className="p-4 rounded-lg bg-secondary/50 border border-border space-y-1">
                <p className="text-sm font-medium">Ready to analyze {activeOrg.name}</p>
                <p className="text-xs text-muted-foreground">
                  Ask about runway, tasks, burn rate, or fundraising readiness — or pick a prompt on the right.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary border border-border"
                    }`}
                  >
                    <p>{m.content || (isStreaming && m.role === "assistant" ? "..." : "")}</p>
                  </div>
                </div>
              ))
            )}
            <div ref={scrollEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="pt-3 mt-3 border-t border-border flex gap-2 flex-shrink-0"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about burn, tasks, readiness, or strategy"
              disabled={isStreaming}
              className="h-9"
            />
            <Button type="submit" size="sm" className="h-9 px-3" disabled={isStreaming || !input.trim()}>
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <Card className="p-4 space-y-2.5 h-fit bg-card border-border">
          <h3 className="font-medium text-[13px] text-muted-foreground">Quick prompts</h3>
          <div className="space-y-1.5">
            {quickPrompts.map((p) => (
              <button
                key={p}
                onClick={() => void handleSend(p)}
                disabled={isStreaming}
                className="w-full text-left text-[13px] px-3 py-2.5 rounded-lg border border-border hover:bg-secondary/70 transition-colors"
              >
                {p}
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
