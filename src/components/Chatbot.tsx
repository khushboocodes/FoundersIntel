import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Send, MessageCircle, RotateCcw } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { toast } from "sonner";

interface SupportMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

interface Conversation {
  id: string;
  messages?: SupportMsg[];
}

export function Chatbot() {
  const { activeOrg } = useApp();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const { data: conversations = [] } = useQuery({
    queryKey: ["ai", "conversations", activeOrg.id, "support"],
    enabled: !!activeOrg.id,
    queryFn: () =>
      apiRequest<Conversation[]>("/api/v1/ai/conversations?assistantType=support"),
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
        // Ignore stale selection
      }
    })();
    return () => {
      active = false;
    };
  }, [activeConversationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      let convId = activeConversationId;
      if (!convId) {
        const created = await apiRequest<Conversation>("/api/v1/ai/conversations", {
          method: "POST",
          body: { assistantType: "support", title: "Support Chat" },
        });
        convId = created.id;
        setConversationId(created.id);
      }
      return apiRequest<{ userMessage: SupportMsg; assistantMessage: SupportMsg }>(
        `/api/v1/ai/conversations/${convId}/messages`,
        { method: "POST", body: { content: text } },
      );
    },
    onSuccess: (res) => {
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || sendMutation.isPending) return;
    setInput("");
    sendMutation.mutate(content);
  };

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <Badge variant="outline" className="gap-1 mb-2">
            <MessageCircle className="w-3 h-3 text-primary" />
            Persistent Support
          </Badge>
          <h1 className="text-2xl font-semibold">FoundersIntel Support Chat</h1>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            const created = await apiRequest<Conversation>("/api/v1/ai/conversations", {
              method: "POST",
              body: { assistantType: "support", title: "New Support Ticket" },
            });
            setConversationId(created.id);
            setMessages([]);
          }}
        >
          <RotateCcw className="w-4 h-4 mr-2" />
          New Ticket
        </Button>
      </div>

      <Card className="p-4 md:p-6 flex flex-col h-[560px]">
        <div className="flex-1 overflow-y-auto space-y-3 pr-2">
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ask any question about features, team permissions, billing, or exports.
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] px-4 py-2.5 rounded-xl text-sm whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted border border-border"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSend} className="pt-4 border-t flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe your question or issue..."
            disabled={sendMutation.isPending}
          />
          <Button type="submit" disabled={sendMutation.isPending || !input.trim()}>
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}
