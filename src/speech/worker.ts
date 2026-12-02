/// <reference lib="webworker" />
// On-device STT (Whisper) and TTS (MMS VITS) via transformers.js. Runs off the UI thread.
import { pipeline, env } from "@huggingface/transformers";
env.allowLocalModels = false;
env.useBrowserCache = true;  // Cache API: model files persist across reloads
env.useWasmCache = true;

let asr: any = null;
let voice: { model: string; pipeline: ReturnType<typeof loadVoice> } | undefined;
const speechLanguages = { en: "english", fr: "french", pt: "portuguese" } as const;
const loadVoice = (model: string, progress_callback: (p: any) => void) => pipeline("text-to-speech", model, { device: "wasm", progress_callback });
const post = (m: any, t?: Transferable[]) => (self as any).postMessage(m, t ?? []);

self.onmessage = async (e: MessageEvent) => {
  const { id, type, audio, text, model } = e.data;
  const lang = e.data.lang as keyof typeof speechLanguages;
  const report = (p: any) => post({ id, type: "progress", phase: type, p });
  try {
    if (type === "stt") {
      if (!asr) {
        const modelId = model || "onnx-community/whisper-base";
        const progress_callback = report;
        // Android WebViews can expose navigator.gpu without a usable adapter.
        try {
          if (await navigator.gpu?.requestAdapter()) {
            asr = await pipeline("automatic-speech-recognition", modelId, {
              device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, progress_callback,
            });
          }
        } catch (error) {
          console.warn("Whisper WebGPU initialization failed; trying WASM", error);
        }
        asr ??= await pipeline("automatic-speech-recognition", modelId, { device: "wasm", dtype: "q8", progress_callback });
      }
      report({ status: "ready" });
      const out: any = await asr(audio, { language: speechLanguages[lang], task: "transcribe" });
      post({ id, type: "done", text: (out.text as string).trim() });
    } else if (type === "tts") {
      if (voice?.model !== model) {
        const previous = voice;
        voice = undefined;
        if (previous) await (await previous.pipeline).dispose();
        voice = { model, pipeline: loadVoice(model, report) };
      }
      const selected = voice!;
      let tts;
      try { tts = await selected.pipeline; }
      catch (error) { if (voice === selected) voice = undefined; throw error; }
      report({ status: "ready" });
      const out = await tts(text);
      if (!("audio" in out) || !(out.audio instanceof Float32Array)) throw new Error("The voice model returned no mono waveform.");
      post({ id, type: "done", audio: out.audio, rate: out.sampling_rate }, [out.audio.buffer]);
    }
  } catch (err: any) {
    post({ id, type: "error", error: String(err?.message ?? err) });
  }
};
