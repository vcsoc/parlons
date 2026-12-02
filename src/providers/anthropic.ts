import type { ChatMessage, LLMProvider, ProviderConfig } from "./types";
import { readSSE } from "./openai";

export function anthropic(cfg: ProviderConfig): LLMProvider {
  const base = (cfg.baseUrl || "https://api.anthropic.com").replace(/\/+$/, "");
  return {
    label: `Anthropic ${cfg.model}`,
    async chat(messages: ChatMessage[], onToken, signal) {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const res = await fetch(`${base}/v1/messages`, {
        method: "POST", signal,
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: cfg.model, max_tokens: 1024, stream: true, system,
          messages: messages.filter((m) => m.role !== "system"),
        }),
      });
      if (!res.ok || !res.body) throw new Error(`${res.status} ${await res.text().catch(() => "")}`);
      return readSSE(res.body, (d) => {
        try { const j = JSON.parse(d); return j.type === "content_block_delta" ? j.delta?.text ?? "" : ""; }
        catch { return ""; }
      }, onToken);
    },
  };
}
