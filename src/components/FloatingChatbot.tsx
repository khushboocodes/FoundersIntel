import { useState, useRef, useEffect } from "react";
import { Send, X, MessageCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Card } from "./ui/card";
import { apiRequest } from "../lib/api";
import { useApp } from "../context/AppContext";
import { toast } from "sonner";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export function FloatingChatbot() {
  const { activeOrg } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "Hi! Ask me anything about your live FoundersIntel workspace.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = async () => {
    const content = input.trim();
    if (!content || isLoading || !activeOrg.id) return;
    setInput("");
    setIsLoading(true);
    try {
      let id = convId;
      if (!id) {
        const created = await apiRequest<{ id: string }>("/api/v1/ai/conversations", {
          method: "POST",
          body: { assistantType: "cofounder", title: "Quick Floating Chat" },
        });
        id = created.id;
        setConvId(id);
      }
      const res = await apiRequest<{ userMessage: Message; assistantMessage: Message }>(
        `/api/v1/ai/conversations/${id}/messages`,
        { method: "POST", body: { content } },
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Open AI Quick Chat"
        className="fixed bottom-6 right-6 z-40 w-11 h-11 rounded-full bg-primary text-primary-foreground border border-border flex items-center justify-center hover:opacity-90 transition-opacity"
      >
        <MessageCircle className="w-5 h-5" strokeWidth={1.6} />
      </button>
    );
  }

  return (
    <Card className="fixed bottom-6 right-6 z-50 w-80 sm:w-96 h-[440px] flex flex-col shadow-2xl overflow-hidden">
      <div className="px-4 py-3 bg-primary text-primary-foreground flex items-center justify-between">
        <span className="text-sm font-semibold">AI Quick Assistant</span>
        <button onClick={() => setIsOpen(false)} aria-label="Close quick chat">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] px-3 py-2 rounded-lg whitespace-pre-wrap ${
                m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendMessage();
        }}
        className="p-2.5 border-t flex gap-2"
      >
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything..."
          className="h-8 text-xs"
          disabled={isLoading}
        />
        <Button type="submit" size="sm" className="h-8 px-2.5" disabled={isLoading || !input.trim()}>
          <Send className="w-3.5 h-3.5" />
        </Button>
      </form>
    </Card>
  );
}
