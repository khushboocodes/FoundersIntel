import { env } from "../config/env.js";

export type AiTaskRole = "chat" | "reasoning";

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiCompletionResult {
  content: string;
  modelId: string;
  provider: string;
  tokenUsage: number;
  promptVersion: string;
}

async function resolveOllamaModel(preferred: string): Promise<string> {
  try {
    const res = await fetch(`${env.OLLAMA_BASE_URL}/api/tags`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return preferred;
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const names = (data.models ?? []).map((m) => m.name);
    if (names.length === 0) return preferred;
    if (names.includes(preferred)) return preferred;
    // Match prefix (e.g. llama3:latest if llama3.2:3b isn't pulled yet)
    const fallback =
      names.find((n) => n.startsWith(preferred.split(":")[0])) ?? names[0];
    return fallback;
  } catch {
    return preferred;
  }
}

async function callOllamaChat(
  messages: AiChatMessage[],
  role: AiTaskRole,
  jsonMode = false,
): Promise<AiCompletionResult> {
  const preferred = role === "reasoning" ? env.OLLAMA_REASONING_MODEL : env.OLLAMA_CHAT_MODEL;
  const model = await resolveOllamaModel(preferred);

  const res = await fetch(`${env.OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      ...(jsonMode ? { format: "json" } : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama error (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as {
    message?: { content?: string };
    eval_count?: number;
    prompt_eval_count?: number;
  };

  return {
    content: data.message?.content?.trim() ?? "",
    modelId: model,
    provider: "ollama",
    tokenUsage: (data.eval_count ?? 0) + (data.prompt_eval_count ?? 0),
    promptVersion: "v1",
  };
}

async function callGeminiChat(
  messages: AiChatMessage[],
  jsonMode = false,
): Promise<AiCompletionResult> {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
      contents,
      generationConfig: {
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        temperature: jsonMode ? 0.2 : 0.6,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini error (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { totalTokenCount?: number };
  };

  return {
    content: data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "",
    modelId: env.GEMINI_MODEL,
    provider: "gemini",
    tokenUsage: data.usageMetadata?.totalTokenCount ?? 0,
    promptVersion: "v1",
  };
}

async function callGroqChat(
  messages: AiChatMessage[],
  role: AiTaskRole,
  jsonMode = false,
): Promise<AiCompletionResult> {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const model = role === "reasoning" ? "llama-3.3-70b-versatile" : "llama-3.1-8b-instant";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model,
      messages,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(`Groq error (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
  };

  return {
    content: data.choices?.[0]?.message?.content?.trim() ?? "",
    modelId: model,
    provider: "groq",
    tokenUsage: data.usage?.total_tokens ?? 0,
    promptVersion: "v1",
  };
}

/** Provider-agnostic AI Gateway supporting local Ollama and free-tier Gemini/Groq APIs. */
export async function generateCompletion(params: {
  messages: AiChatMessage[];
  role?: AiTaskRole;
  jsonMode?: boolean;
  fallbackContent: string;
}): Promise<AiCompletionResult> {
  const role = params.role ?? "chat";
  const jsonMode = params.jsonMode ?? false;

  const order: Array<"ollama" | "gemini" | "groq"> = [env.AI_PROVIDER];
  if (!order.includes("gemini") && env.GEMINI_API_KEY) order.push("gemini");
  if (!order.includes("groq") && env.GROQ_API_KEY) order.push("groq");
  if (!order.includes("ollama")) order.push("ollama");

  for (const provider of order) {
    try {
      if (provider === "ollama") {
        const result = await callOllamaChat(params.messages, role, jsonMode);
        if (result.content) return result;
      } else if (provider === "gemini" && env.GEMINI_API_KEY) {
        const result = await callGeminiChat(params.messages, jsonMode);
        if (result.content) return result;
      } else if (provider === "groq" && env.GROQ_API_KEY) {
        const result = await callGroqChat(params.messages, role, jsonMode);
        if (result.content) return result;
      }
    } catch (err) {
      console.warn(`[AIGateway:${provider}] fallback triggered:`, (err as Error).message);
    }
  }

  return {
    content: params.fallbackContent,
    modelId: "deterministic-fallback",
    provider: "fallback",
    tokenUsage: 0,
    promptVersion: "v1",
  };
}

/** Streams completion tokens via Ollama, Gemini SSE, Groq SSE, or paced fallback chunks. */
export async function generateCompletionStream(params: {
  messages: AiChatMessage[];
  role?: AiTaskRole;
  fallbackContent: string;
  onToken: (token: string) => void;
}): Promise<AiCompletionResult> {
  const role = params.role ?? "chat";
  const order: Array<"ollama" | "gemini" | "groq"> = [env.AI_PROVIDER];
  if (!order.includes("gemini") && env.GEMINI_API_KEY) order.push("gemini");
  if (!order.includes("groq") && env.GROQ_API_KEY) order.push("groq");
  if (!order.includes("ollama")) order.push("ollama");

  for (const provider of order) {
    try {
      if (provider === "ollama") {
        const preferred = role === "reasoning" ? env.OLLAMA_REASONING_MODEL : env.OLLAMA_CHAT_MODEL;
        const model = await resolveOllamaModel(preferred);
        const res = await fetch(`${env.OLLAMA_BASE_URL}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({ model, messages: params.messages, stream: true }),
        });
        if (!res.ok || !res.body) throw new Error(`Ollama stream error (${res.status})`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let full = "";
        let tokenUsage = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const json = JSON.parse(trimmed) as {
                message?: { content?: string };
                eval_count?: number;
                prompt_eval_count?: number;
              };
              const piece = json.message?.content ?? "";
              if (piece) {
                full += piece;
                params.onToken(piece);
              }
              if (json.eval_count || json.prompt_eval_count) {
                tokenUsage = (json.eval_count ?? 0) + (json.prompt_eval_count ?? 0);
              }
            } catch {
              // Ignore partial line
            }
          }
        }
        if (full.trim()) {
          return { content: full.trim(), modelId: model, provider: "ollama", tokenUsage, promptVersion: "v1" };
        }
      } else if (provider === "gemini" && env.GEMINI_API_KEY) {
        const systemText = params.messages
          .filter((m) => m.role === "system")
          .map((m) => m.content)
          .join("\n\n");
        const contents = params.messages
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          }));
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:streamGenerateContent?alt=sse&key=${env.GEMINI_API_KEY}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({
            ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
            contents,
            generationConfig: { temperature: 0.6 },
          }),
        });
        if (!res.ok || !res.body) throw new Error(`Gemini stream error (${res.status})`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let full = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload) as {
                candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
              };
              const piece = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
              if (piece) {
                full += piece;
                params.onToken(piece);
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
        if (full.trim()) {
          return { content: full.trim(), modelId: env.GEMINI_MODEL, provider: "gemini", tokenUsage: 0, promptVersion: "v1" };
        }
      } else if (provider === "groq" && env.GROQ_API_KEY) {
        const model = role === "reasoning" ? "llama-3.3-70b-versatile" : "llama-3.1-8b-instant";
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${env.GROQ_API_KEY}`,
          },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({ model, messages: params.messages, stream: true }),
        });
        if (!res.ok || !res.body) throw new Error(`Groq stream error (${res.status})`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let full = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const piece = json.choices?.[0]?.delta?.content ?? "";
              if (piece) {
                full += piece;
                params.onToken(piece);
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
        if (full.trim()) {
          return { content: full.trim(), modelId: model, provider: "groq", tokenUsage: 0, promptVersion: "v1" };
        }
      }
    } catch (err) {
      console.warn(`[AIGateway:stream:${provider}] fallback triggered:`, (err as Error).message);
    }
  }

  // Emit fallback smoothly in small word chunks so streaming UI feels natural even offline
  const words = params.fallbackContent.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 3) {
    params.onToken(words.slice(i, i + 3).join(""));
    await new Promise((r) => setTimeout(r, 12));
  }

  return {
    content: params.fallbackContent,
    modelId: "deterministic-fallback",
    provider: "fallback",
    tokenUsage: 0,
    promptVersion: "v1",
  };
}

/** Generates 768-dimensional embeddings via Ollama or Gemini (returns null if unavailable). */
export async function generateEmbedding768(text: string): Promise<number[] | null> {
  try {
    if (env.AI_PROVIDER === "gemini" && env.GEMINI_API_KEY) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_EMBEDDING_MODEL}:embedContent?key=${env.GEMINI_API_KEY}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          content: { parts: [{ text }] },
          outputDimensionality: 768,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { embedding?: { values?: number[] } };
        if (data.embedding?.values?.length === 768) return data.embedding.values;
      }
    }

    const res = await fetch(`${env.OLLAMA_BASE_URL}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        model: env.OLLAMA_EMBEDDING_MODEL,
        prompt: text,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { embedding?: number[] };
      if (data.embedding?.length === 768) return data.embedding;
    }
  } catch {
    // Graceful fallback when embedding model isn't pulled yet
  }
  return null;
}
