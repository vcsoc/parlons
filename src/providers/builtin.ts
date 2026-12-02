import type { WebWorkerMLCEngine } from "@mlc-ai/web-llm";
import type { ChatMessage, LLMProvider, ProgressFn } from "./types";

export const SMALL_MODEL = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

/** On-device LLM via WebLLM (WebGPU). Downloaded once, cached, works offline. */
export const BUILTIN_MODELS = [
  { id: SMALL_MODEL, note: "smallest download; lighter on phones" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", note: "~1 GB, better French" },
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC", note: "~2 GB, better French" },
  { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", note: "~2 GB" },
  { id: "Qwen2.5-7B-Instruct-q4f16_1-MLC", note: "~5 GB, desktop GPU" },
];

let active: { worker: Worker; engine: WebWorkerMLCEngine; model: string; ready: boolean } | undefined;

async function loadModel(model: string, report: ProgressFn, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (active?.ready && active.model === model) return active.engine;
  if (active && !active.ready) throw new Error("A tutor model is already loading. Wait for it to finish or tap Stop.");
  report("Checking device compatibility", undefined, "The built-in tutor requires WebGPU and GPU memory.");
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  if (!adapter?.features.has("shader-f16")) {
    throw new Error("This device cannot run the built-in tutor. Open Settings → Brain and choose a connected provider, such as Ollama or OpenAI.");
  }
  const webllm = await import("@mlc-ai/web-llm");
  signal?.throwIfAborted();
  if (active?.ready && active.model === model) return active.engine;
  if (active && !active.ready) throw new Error("A tutor model is already loading.");
  active?.worker.terminate();
  const worker = new Worker(new URL("./llm-worker.ts", import.meta.url), { type: "module" });
  const engine = new webllm.WebWorkerMLCEngine(worker);
  const session: NonNullable<typeof active> = { worker, engine, model, ready: false };
  active = session;
  try {
    await new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      let lastUpdate = "";
      const abort = () => finish(signal?.reason ?? new DOMException("Stopped", "AbortError"));
      const failed = () => finish(new Error("The device could not start the tutor model. Try the smallest model or use a connected provider in Settings."));
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => finish(new Error("The model stopped making progress. Check your connection and storage, then retry or choose a smaller model in Settings.")), 90000);
      };
      const finish = (error?: unknown) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        worker.removeEventListener("error", failed);
        engine.setInitProgressCallback(() => {});
        if (error !== undefined) reject(error); else resolve();
      };
      signal?.addEventListener("abort", abort, { once: true });
      worker.addEventListener("error", failed, { once: true });
      if (signal?.aborted) { abort(); return; }
      arm();
      report("Preparing tutor model", undefined, "Connecting to model storage; the first file may take a while.");
      engine.setInitProgressCallback(({ progress, text }) => {
        if (lastUpdate !== text) { lastUpdate = text; arm(); }
        const detail = text.replace(/\s+/g, " ").trim();
        const downloading = /fetch|download/i.test(detail);
        report(downloading ? "Downloading tutor model" : "Loading tutor model", downloading && progress > 0 && progress < 1 ? progress * 100 : undefined, detail);
      });
      void engine.reload(model).then(() => finish(), finish);
    });
    session.ready = true;
    return engine;
  } catch (error) {
    worker.terminate();
    if (active === session) active = undefined;
    throw error;
  }
}

export function builtin(modelId: string, onProgress: ProgressFn): LLMProvider {
  return {
    label: `On-device ${modelId}`,
    async chat(messages: ChatMessage[], onToken, signal) {
      const engine = await loadModel(modelId, onProgress, signal);
      signal?.throwIfAborted();
      onProgress("Waiting for the tutor…");
      const abort = () => engine.interruptGenerate();
      signal?.addEventListener("abort", abort, { once: true });
      try {
        let full = "";
        const stream = await engine.chat.completions.create({ messages, stream: true, max_tokens: 400, temperature: 0.6, frequency_penalty: 0.5, presence_penalty: 0.3 });
        for await (const chunk of stream) {
          if (signal?.aborted) break;
          const t = chunk.choices[0]?.delta?.content ?? "";
          if (t) { full += t; onToken(t); }
        }
        return full;
      } finally { signal?.removeEventListener("abort", abort); }
    },
  };
}
