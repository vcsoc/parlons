import type { ChatMessage, LLMProvider, ProgressFn } from "./types";

/** On-device LLM via WebLLM (WebGPU). Downloaded once, cached, works offline. */
export const BUILTIN_MODELS = [
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", note: "~1 GB, fast, good for phones" },
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC", note: "~2 GB, better French" },
  { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", note: "~2 GB" },
  { id: "Qwen2.5-7B-Instruct-q4f16_1-MLC", note: "~5 GB, desktop GPU" },
];

let engine: any = null, loadedId = "";

export function builtin(modelId: string, onProgress: ProgressFn): LLMProvider {
  return {
    label: `On-device ${modelId}`,
    async chat(messages: ChatMessage[], onToken, signal) {
      if (!("gpu" in navigator)) throw new Error("WebGPU not available here — pick a connected provider instead.");
      if (!engine || loadedId !== modelId) {
        const webllm = await import("@mlc-ai/web-llm");
        const cached = await webllm.hasModelInCache(modelId).catch(() => false);
        const title = cached ? "Loading on-device model (cached)" : "Downloading on-device model";
        engine = await webllm.CreateMLCEngine(modelId, { initProgressCallback: (r) => onProgress(title, Math.min(99, r.progress * 100), r.text.replace(/\s+/g, " ").slice(0, 70)) });
        loadedId = modelId;
      }
      let full = "";
      const stream = await engine.chat.completions.create({ messages, stream: true, max_tokens: 400, temperature: 0.6, frequency_penalty: 0.5, presence_penalty: 0.3 });
      for await (const chunk of stream) {
        if (signal?.aborted) { engine.interruptGenerate(); break; }
        const t = chunk.choices[0]?.delta?.content ?? "";
        if (t) { full += t; onToken(t); }
      }
      return full;
    },
  };
}
