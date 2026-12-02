import type { ChatMessage, LLMProvider, ProviderConfig } from "./types";

/** Works with OpenAI, Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Groq, any LAN box... */
export function openAICompatible(cfg: ProviderConfig): LLMProvider {
  const base = cfg.baseUrl.replace(/\/+$/, "");
  return {
    label: `${cfg.model} @ ${base}`,
    async chat(messages: ChatMessage[], onToken, signal) {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST", signal,
        headers: {
          "Content-Type": "application/json",
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: cfg.model, messages, stream: true, max_tokens: 400, frequency_penalty: 0.5, presence_penalty: 0.3 }),
      });
      if (!res.ok || !res.body) throw new Error(`${res.status} ${await res.text().catch(() => "")}`);
      return readSSE(res.body, (data) => {
        try { return JSON.parse(data).choices?.[0]?.delta?.content ?? ""; } catch { return ""; }
      }, onToken);
    },
  };
}

export async function readSSE(
  body: ReadableStream<Uint8Array>,
  extract: (data: string) => string,
  onToken: (t: string) => void,
): Promise<string> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "", full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      const t = extract(data);
      if (t) { full += t; onToken(t); }
    }
  }
  return full;
}
