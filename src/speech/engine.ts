// Unified speech API: STT + TTS, each either on-device (worker) or OS/browser native.
export type SttMode = "builtin" | "native";
export type TtsMode = "builtin" | "native";

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let seq = 0;
const pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void; prog?: (s: string) => void }>();
worker.onmessage = (e) => {
  const m = e.data, p = pending.get(m.id);
  if (!p) return;
  if (m.type === "progress") { p.prog?.(m.p.status === "progress" ? `${m.p.file} ${Math.round(m.p.progress)}%` : m.p.status); return; }
  pending.delete(m.id);
  m.type === "error" ? p.rej(new Error(m.error)) : p.res(m);
};
const call = (msg: any, prog?: (s: string) => void, tr: Transferable[] = []) =>
  new Promise<any>((res, rej) => { const id = ++seq; pending.set(id, { res, rej, prog }); worker.postMessage({ ...msg, id }, tr); });

// ---------- recording ----------
export class Recorder {
  private ctx = new AudioContext();
  private stream?: MediaStream; private rec?: MediaRecorder; private chunks: Blob[] = [];
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.chunks = []; this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => this.chunks.push(e.data);
    this.rec.start();
  }
  /** Returns mono 16 kHz Float32 PCM, as Whisper expects. */
  stop(): Promise<Float32Array> {
    return new Promise((resolve) => {
      this.rec!.onstop = async () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        const buf = await new Blob(this.chunks).arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(buf);
        const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
        const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
        resolve((await off.startRendering()).getChannelData(0));
      };
      this.rec!.stop();
    });
  }
}

export async function transcribe(pcm: Float32Array, model: string, prog?: (s: string) => void): Promise<string> {
  return (await call({ type: "stt", audio: pcm, model }, prog)).text;
}

// ---------- native speech recognition (Web Speech API; fr-CA) ----------
export function nativeListen(lang: string): { result: Promise<string>; stop: () => void } {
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

export function stopSpeaking() { current?.stop(); speechSynthesis.cancel(); }

export async function speak(text: string, mode: TtsMode, opts: { lang: string; rate: number; voiceURI?: string }, prog?: (s: string) => void) {
  if (!text.trim()) return;
  if (mode === "builtin") {
    const r = await call({ type: "tts", text }, prog);
    audioCtx ??= new AudioContext();
    const buf = audioCtx.createBuffer(1, r.audio.length, r.rate);
    buf.copyToChannel(r.audio, 0);
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.playbackRate.value = opts.rate;
    src.connect(audioCtx.destination); current = src;
    await new Promise<void>((done) => { src.onended = () => done(); src.start(); });
  } else {
    await new Promise<void>((done) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = opts.lang; u.rate = opts.rate;
      const v = speechSynthesis.getVoices().find((v) => v.voiceURI === opts.voiceURI) ??
        speechSynthesis.getVoices().find((v) => v.lang === opts.lang) ??
        speechSynthesis.getVoices().find((v) => v.lang.startsWith("fr"));
      if (v) u.voice = v;
      u.onend = u.onerror = () => done();
      speechSynthesis.speak(u);
    });
  }
}

export const frenchVoices = () => speechSynthesis.getVoices().filter((v) => v.lang.startsWith("fr"));
