import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { metrics } from "../metrics";
import { PRACTICE_LANGUAGES, sameLanguage, type PracticeLocale, type SpeechLanguage } from "../tutor/languages";
// Unified speech API: STT + TTS, each either on-device (worker) or OS/browser native.
export type SttMode = "builtin" | "native";
export type TtsMode = "builtin" | "native";

export type Prog = (label: string, pct?: number, detail?: string) => void;
export const WHISPER_MODEL = Capacitor.getPlatform() === "android" ? "onnx-community/whisper-tiny" : "onnx-community/whisper-base";
let worker: Worker | undefined;
let seq = 0;
interface Pending { res: (v: any) => void; rej: (e: Error) => void; prog?: Prog; title: string; files: Map<string, { loaded: number; total: number }>; activity: () => void }
const pending = new Map<number, Pending>();
const mb = (n: number) => (n / 1048576).toFixed(n > 1e8 ? 0 : 1);
function resetWorker(error: Error) {
  worker?.terminate();
  worker = undefined;
  for (const p of pending.values()) p.rej(error);
  pending.clear();
}

function onWorkerMessage(e: MessageEvent) {
  const m = e.data, p = pending.get(m.id);
  if (!p) return;
  if (m.type === "progress") {
    const q = m.p;
    p.activity();
    if (q.file && ["initiate", "progress", "done"].includes(q.status)) {
      const prev = p.files.get(q.file);
      const total = q.total || prev?.total || 0;
      const loaded = q.status === "done" ? total || prev?.loaded || 0 : q.loaded ?? prev?.loaded ?? 0;
      p.files.set(q.file, { total, loaded });
      const received = [...p.files.values()].reduce((sum, f) => sum + f.loaded, 0);
      p.prog?.(p.title, undefined, received ? `${mb(received)} MB read so far` : "Connecting to model storage…");
    } else if (q.status === "ready") p.prog?.(m.phase === "stt" ? "Transcribing recording…" : "Generating audio…");
    return;
  }
  pending.delete(m.id);
  m.type === "error" ? p.rej(new Error(m.error)) : p.res(m);
}
const call = (msg: any, prog: Prog | undefined, title: string, signal?: AbortSignal) =>
  new Promise<any>((resolve, reject) => {
    signal?.throwIfAborted();
    if (!worker) {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = onWorkerMessage;
      worker.onerror = () => resetWorker(new Error("The speech engine stopped. Please try again."));
    }
    let timer: ReturnType<typeof setTimeout>;
    const abort = () => resetWorker(new DOMException("Stopped", "AbortError"));
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); };
    const activity = () => {
      clearTimeout(timer);
      timer = setTimeout(() => resetWorker(new Error("The speech engine stopped responding. Check your connection and retry.")), 90000);
    };
    const id = ++seq;
    pending.set(id, { res: (v) => { cleanup(); resolve(v); }, rej: (e) => { cleanup(); reject(e); }, prog, title, files: new Map(), activity });
    signal?.addEventListener("abort", abort, { once: true });
    activity();
    prog?.(title, undefined, "Checking cached files and connecting to model storage…");
    worker.postMessage({ ...msg, id });
  });

// ---------- recording ----------
export class Recorder {
  private ctx = new AudioContext();
  private stream?: MediaStream; private rec?: MediaRecorder; private chunks: Blob[] = [];
  private cancelled = false;
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (this.cancelled) { this.stream.getTracks().forEach((track) => track.stop()); return; }
    this.chunks = []; this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => this.chunks.push(e.data);
    this.rec.start();
  }
  cancel() {
    this.cancelled = true;
    if (this.rec?.state === "recording") this.rec.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    void this.ctx.close().catch(() => {});
  }
  /** Returns mono 16 kHz Float32 PCM, as Whisper expects. */
  stop(): Promise<Float32Array> {
    return new Promise((resolve, reject) => {
      this.rec!.onstop = async () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        try {
          const buf = await new Blob(this.chunks).arrayBuffer();
          const decoded = await this.ctx.decodeAudioData(buf);
          const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
          const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
          resolve((await off.startRendering()).getChannelData(0));
        } catch (error) { reject(error); }
        finally { void this.ctx.close().catch(() => {}); }
      };
      this.rec!.stop();
    });
  }
}

export async function transcribe(pcm: Float32Array, model: string, lang: SpeechLanguage, prog?: Prog, signal?: AbortSignal): Promise<string> {
  metrics.begin("stt"); const t0 = performance.now();
  try { return (await call({ type: "stt", audio: pcm, model: model || WHISPER_MODEL, lang }, prog, "Preparing Whisper speech model", signal)).text; }
  finally { const dt = (performance.now() - t0) / 1000; metrics.end("stt", { rate: pcm.length / 16000 / dt, unit: "× realtime", latencyMs: dt * 1000 }); }
}

// ---------- native speech recognition ----------
export function nativeListen(lang: string): { result: Promise<string>; stop: () => void } {
  if (Capacitor.isNativePlatform()) { // iOS/Android: OS recognizer through the Capacitor plugin (WebViews have no Web Speech API)
    let last = "", stopped = false, started = false;
    let handle: { remove: () => Promise<void> } | undefined;
    let resolve!: (v: string) => void, reject!: (e: Error) => void;
    const result = new Promise<string>((res, rej) => { resolve = res; reject = rej; });
    const cleanup = () => { void handle?.remove().catch(() => {}); handle = undefined; };
    (async () => {
      const perm = await SpeechRecognition.requestPermissions();
      if (stopped) return;
      if (perm.speechRecognition !== "granted") throw new Error("Speech recognition permission denied — enable it in system Settings.");
      handle = await SpeechRecognition.addListener("partialResults", (d: { matches?: string[] }) => { last = d.matches?.[0] ?? last; });
      if (stopped) { cleanup(); return; }
      started = true;
      await SpeechRecognition.start({ language: lang, maxResults: 1, partialResults: true, popup: false });
    })().catch((e) => { cleanup(); reject(new Error(e?.message ?? String(e))); });
    return {
      result,
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (!started) { resolve(last); return; }
        void SpeechRecognition.stop().catch(() => {});
        setTimeout(() => { cleanup(); resolve(last); }, 500);
      },
    };
  }
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) throw new Error("Native speech recognition not supported on this platform — use built-in Whisper.");
  const r = new SR(); r.lang = lang; r.interimResults = false;
  const result = new Promise<string>((res, rej) => {
    r.onresult = (e: any) => res(e.results[0][0].transcript);
    r.onerror = (e: any) => rej(new Error(e.error));
    r.onend = () => res("");
  });
  r.start();
  return { result, stop: () => r.stop() };
}

// ---------- TTS ----------
let audioCtx: AudioContext | undefined;
let current: AudioBufferSourceNode | undefined;

// WebView may require a user gesture before allowing playback after async tutor work.
export function preparePlayback(mode: TtsMode) {
  if (mode !== "builtin") return;
  try {
    audioCtx ??= new AudioContext();
    void audioCtx.resume().catch(() => {});
  } catch { /* speak will surface an actionable playback error */ }
}

let cancelNativeSpeech: (() => void) | undefined;

export function stopSpeaking() {
  current?.stop();
  const cancel = cancelNativeSpeech;
  cancelNativeSpeech = undefined;
  cancel?.();
  if (Capacitor.isNativePlatform()) void TextToSpeech.stop().catch(() => {});
  else globalThis.speechSynthesis?.cancel();
}

async function speakOnDevice(text: string, opts: { lang: PracticeLocale; rate: number; voiceURI?: string }, onProgress?: (frac: number) => void, signal?: AbortSignal) {
  cancelNativeSpeech?.();
  let cancel!: () => void;
  const stopped = new Promise<void>((resolve) => { cancel = resolve; });
  cancelNativeSpeech = cancel;
  let timer: number | undefined;
  let timeout: number | undefined;
  let started = false;
  const stop = () => { if (cancelNativeSpeech === cancel) stopSpeaking(); };
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const playback = async () => {
      const { voices } = await TextToSpeech.getSupportedVoices();
      if (cancelNativeSpeech !== cancel) return;
      const matching = (v: VoiceOption) => sameLanguage(v.lang, opts.lang);
      const choices = [
        voices.findIndex((v) => matching(v) && v.voiceURI === opts.voiceURI),
        voices.findIndex((v) => v.lang.toLowerCase() === opts.lang.toLowerCase() && v.localService),
        voices.findIndex((v) => v.lang.toLowerCase() === opts.lang.toLowerCase()),
        voices.findIndex((v) => matching(v) && v.localService),
        voices.findIndex(matching),
      ];
      const voice = choices.find((index) => index >= 0);
      if (voice === undefined && !(await TextToSpeech.isLanguageSupported({ lang: opts.lang })).supported) {
        throw new Error(`No device voice is available for ${PRACTICE_LANGUAGES[opts.lang].label}. Choose the built-in voice in Settings or install a system voice.`);
      }
      if (cancelNativeSpeech !== cancel) return;
      const t0 = performance.now(), duration = (text.length / (14 * opts.rate)) * 1000;
      if (onProgress) timer = window.setInterval(() => onProgress(Math.min(0.99, (performance.now() - t0) / duration)), 80);
      started = true;
      metrics.begin("tts");
      await TextToSpeech.speak({ text, rate: opts.rate, lang: voice === undefined ? opts.lang : voices[voice].lang, voice });
    };
    const deadline = new Promise<never>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error("The device voice stopped responding.")), Math.max(15000, text.length * 160 / opts.rate));
    });
    await Promise.race([stopped, playback(), deadline]);
  } catch (error) {
    stop();
    throw error;
  } finally {
    signal?.removeEventListener("abort", stop);
    clearTimeout(timeout);
    clearInterval(timer);
    if (started) metrics.end("tts");
    if (cancelNativeSpeech === cancel) cancelNativeSpeech = undefined;
  }
}

/** onProgress(frac 0..1, charIndex?) fires while speaking. Exact char index when the voice reports word
 *  boundaries; otherwise an estimate from elapsed time. */
export async function speak(
  text: string, mode: TtsMode, opts: { lang: PracticeLocale; rate: number; voiceURI?: string },
  prog?: Prog, onProgress?: (frac: number, charIndex?: number) => void, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!text.trim()) return;
  if (mode === "builtin") {
    metrics.begin("tts"); const t0 = performance.now(); let r: any;
    const language = PRACTICE_LANGUAGES[opts.lang];
    try { r = await call({ type: "tts", text, model: language.mms }, prog, `Preparing ${language.name} voice model`, signal); }
    finally { const dt = (performance.now() - t0) / 1000; metrics.end("tts", r ? { rate: r.audio.length / r.rate / dt, unit: "× realtime", latencyMs: dt * 1000 } : undefined); }
    signal?.throwIfAborted();
    audioCtx ??= new AudioContext();
    if (audioCtx.state !== "running") {
      throw new Error("Audio playback is blocked. Tap the speaker button to play the reply.");
    }
    const buf = audioCtx.createBuffer(1, r.audio.length, r.rate);
    buf.copyToChannel(r.audio, 0);
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.playbackRate.value = opts.rate;
    src.connect(audioCtx.destination); current = src;
    await new Promise<void>((done) => {
      let raf = 0; const t0 = audioCtx!.currentTime, dur = buf.duration / opts.rate;
      const tick = () => { onProgress?.(Math.min(1, (audioCtx!.currentTime - t0) / dur)); raf = requestAnimationFrame(tick); };
      src.onended = () => { if (current === src) current = undefined; cancelAnimationFrame(raf); done(); };
      src.start(); tick();
    });
  } else if (Capacitor.isNativePlatform()) {
    await speakOnDevice(text, opts, onProgress, signal);
  } else {
    const synth = globalThis.speechSynthesis;
    if (!synth) throw new Error("Device voices are unavailable here. Select the built-in voice in Settings.");
    await new Promise<void>((done) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = opts.lang; u.rate = opts.rate;
      const voices = synth.getVoices().filter((v) => sameLanguage(v.lang, opts.lang));
      const v = voices.find((v) => v.voiceURI === opts.voiceURI) ??
        voices.find((v) => v.lang.toLowerCase() === opts.lang.toLowerCase()) ?? voices[0];
      if (v) u.voice = v;
      let gotBoundary = false, timer = 0;
      const t0 = performance.now(), est = (text.length / (14 * opts.rate)) * 1000; // ~14 chars/s fallback
      u.onboundary = (e) => { gotBoundary = true; onProgress?.(e.charIndex / text.length, e.charIndex); };
      let counted = false;
      u.onstart = () => {
        counted = true; metrics.begin("tts");
        timer = window.setInterval(() => { if (!gotBoundary) onProgress?.(Math.min(0.99, (performance.now() - t0) / est)); }, 80);
      };
      u.onend = u.onerror = () => { clearInterval(timer); if (counted) { counted = false; metrics.end("tts"); } done(); };
      synth.speak(u);
    });
  }
}

export type VoiceOption = Pick<SpeechSynthesisVoice, "voiceURI" | "lang" | "name">;
export async function practiceVoices(locale: PracticeLocale): Promise<VoiceOption[]> {
  const voices = Capacitor.isNativePlatform()
    ? (await TextToSpeech.getSupportedVoices()).voices
    : globalThis.speechSynthesis?.getVoices() ?? [];
  return voices.filter((v) => sameLanguage(v.lang, locale));
}
