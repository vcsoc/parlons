import { metrics } from "../metrics";
import { anthropic } from "./anthropic";
import { builtin } from "./builtin";
import { openAICompatible } from "./openai";
import type { LLMProvider, ProgressFn, ProviderConfig } from "./types";

export const PRESETS: Record<string, Partial<ProviderConfig> & { label: string }> = {
  builtin: { label: "Built-in (on-device)", kind: "builtin", model: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC" },
  ollama: { label: "Ollama (this PC / LAN)", kind: "openai-compatible", baseUrl: "http://localhost:11434/v1", model: "llama3.2" },
  lmstudio: { label: "LM Studio", kind: "openai-compatible", baseUrl: "http://localhost:1234/v1", model: "local-model" },
  openai: { label: "OpenAI", kind: "openai-compatible", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  openrouter: { label: "OpenRouter", kind: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", model: "anthropic/claude-3.5-haiku" },
  anthropic: { label: "Anthropic (Claude)", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-3-5-haiku-latest" },
  custom: { label: "Custom OpenAI-compatible URL", kind: "openai-compatible", baseUrl: "http://192.168.1.50:8080/v1", model: "" },
};

function tracked(p: LLMProvider): LLMProvider {
  return {
    ...p,
    async chat(m, onTok, sig) {
      metrics.begin("llm"); const t0 = performance.now(); let first = 0, n = 0;
      try { return await p.chat(m, (t) => { if (!first) first = performance.now(); n++; onTok(t); }, sig); }
      finally {
        const t1 = performance.now();
        metrics.end("llm", { rate: first && n > 1 ? n / ((t1 - first) / 1000) : undefined, unit: "tok/s", latencyMs: (first || t1) - t0 });
      }
    },
  };
}

export function makeProvider(cfg: ProviderConfig, onProgress: ProgressFn): LLMProvider {
  return tracked(raw(cfg, onProgress));
}

function raw(cfg: ProviderConfig, onProgress: ProgressFn): LLMProvider {
  switch (cfg.kind) {
    case "builtin": return builtin(cfg.model, onProgress);
    case "anthropic": return anthropic(cfg);
    default: return openAICompatible(cfg);
  }
}
