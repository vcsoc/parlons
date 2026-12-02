/// <reference lib="webworker" />
// On-device STT (Whisper) and TTS (MMS French VITS) via transformers.js. Runs off the UI thread.
import { pipeline, env } from "@huggingface/transformers";
env.allowLocalModels = false;
env.useBrowserCache = true;  // Cache API: model files persist across reloads
env.useWasmCache = true;

let asr: any = null, tts: any = null;
const device = "gpu" in navigator ? "webgpu" : "wasm";
const post = (m: any, t?: Transferable[]) => (self as any).postMessage(m, t ?? []);

self.onmessage = async (e: MessageEvent) => {
  const { id, type, audio, text, model, lang } = e.data;
  try {
    if (type === "stt") {
      asr ??= await pipeline("automatic-speech-recognition", model || "onnx-community/whisper-base", {
        device: device as any, dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
        progress_callback: (p: any) => post({ id, type: "progress", p }),
      } as any);
      const out: any = await asr(audio, { language: lang === "en" ? "english" : "french", task: "transcribe" });
      post({ id, type: "done", text: (out.text as string).trim() });
    } else if (type === "tts") {
      tts ??= await pipeline("text-to-speech", "Xenova/mms-tts-fra", {
        progress_callback: (p: any) => post({ id, type: "progress", p }),
      } as any);
      const out: any = await tts(text);
      post({ id, type: "done", audio: out.audio, rate: out.sampling_rate }, [out.audio.buffer]);
    }
  } catch (err: any) {
    post({ id, type: "error", error: String(err?.message ?? err) });
  }
};
