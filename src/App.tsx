import { useEffect, useMemo, useRef, useState } from "react";
import { makeProvider } from "./providers";
import type { ChatMessage } from "./providers/types";
import { Recorder, frenchVoices, nativeListen, speak, stopSpeaking, transcribe } from "./speech/engine";
import { SCENARIOS, splitReply, systemPrompt } from "./tutor/prompts";
import { useSettings } from "./settings";
import { SettingsPanel } from "./SettingsPanel";

interface Turn { role: "user" | "assistant"; text: string; correction?: string }

/** Pulls complete sentences off the front of a streaming buffer so TTS can start early. */
const SENTENCE = /^(.+?[.!?…]+["»)]?)(\s+|$)/s;

export function App() {
  const [s, patch] = useSettings();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState("Ready");
  const [busy, setBusy] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [showSettings, setShowSettings] = useState(false);
  const [text, setText] = useState("");
  const rec = useRef<Recorder | null>(null);
  const native = useRef<ReturnType<typeof nativeListen> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const history = useRef<ChatMessage[]>([]);

  useEffect(() => { speechSynthesis.getVoices(); }, []);
  useEffect(() => bottom.current?.scrollIntoView({ behavior: "smooth" }), [turns]);

  const scenario = SCENARIOS.find((x) => x.id === s.scenario) ?? SCENARIOS[0];
  const system = useMemo(
    () => systemPrompt({ exam: s.exam, level: s.level, scenario, nativeHelp: s.nativeHelp, correct: s.correct }),
    [s.exam, s.level, scenario, s.nativeHelp, s.correct],
  );

  async function respond(userText: string) {
    setTurns((t) => [...t, { role: "user", text: userText }, { role: "assistant", text: "" }]);
    history.current.push({ role: "user", content: userText });
    setBusy("thinking"); setStatus("Thinking…");
    abort.current = new AbortController();
    const provider = makeProvider(s.provider, setStatus);
    let buf = "", full = "", inCorrection = false;
    const speakQueue: Promise<void>[] = [];
    let chain = Promise.resolve();
    const enqueue = (sentence: string) => {
      chain = chain.then(() => speak(sentence, s.tts, { lang: s.lang, rate: s.rate, voiceURI: s.voiceURI }, setStatus));
      speakQueue.push(chain);
    };
    try {
      await provider.chat([{ role: "system", content: system }, ...history.current], (tok) => {
        full += tok;
        const { spoken, correction } = splitReply(full);
        setTurns((t) => [...t.slice(0, -1), { role: "assistant", text: spoken, correction }]);
        if (inCorrection) return;
        buf += tok;
        const k = buf.indexOf("[CORRECTION]");
        if (k >= 0) { buf = buf.slice(0, k); inCorrection = true; }
        let m;
        while ((m = SENTENCE.exec(buf)) && (inCorrection || buf.length > m[0].length)) {
          setBusy("speaking"); enqueue(m[1]); buf = buf.slice(m[0].length);
        }
      }, abort.current.signal);
      if (buf.trim()) { setBusy("speaking"); enqueue(buf); }
      await chain;
      history.current.push({ role: "assistant", content: full });
      setStatus("Your turn");
    } catch (e: any) {
      setStatus(`Error: ${e.message}`);
    } finally {
      setBusy("idle");
      if (s.autoListen && !abort.current?.signal.aborted) void startListening();
    }
  }

  async function startListening() {
    stopSpeaking();
    try {
      setBusy("listening"); setStatus("Listening… tap to send");
      if (s.stt === "native") native.current = nativeListen(s.lang);
      else { rec.current = new Recorder(); await rec.current.start(); }
    } catch (e: any) { setBusy("idle"); setStatus(`Mic error: ${e.message}`); }
  }

  async function stopListening() {
    try {
      setStatus("Transcribing…"); setBusy("thinking");
      let said = "";
      if (s.stt === "native") { native.current!.stop(); said = await native.current!.result; }
      else said = await transcribe(await rec.current!.stop(), "", setStatus);
      if (!said) { setBusy("idle"); setStatus("Didn't catch that — try again"); return; }
      await respond(said);
    } catch (e: any) { setBusy("idle"); setStatus(`Error: ${e.message}`); }
  }

  function interrupt() { abort.current?.abort(); stopSpeaking(); setBusy("idle"); setStatus("Stopped"); }
  function reset() { interrupt(); setTurns([]); history.current = []; }
  async function opener() {
    if (turns.length) return;
    await respond("Bonjour! Commençons.");
    setTurns((t) => t.slice(1)); // hide the synthetic first user turn
  }

  const micAction = busy === "listening" ? stopListening : busy === "idle" ? startListening : interrupt;
  const micLabel = { idle: "🎤 Speak", listening: "⏹ Send", thinking: "✋ Stop", speaking: "✋ Stop" }[busy];

  return (
    <div className="app">
      <header>
        <strong>Parlons</strong>
        <span className="tag">{s.exam} · {s.level} · {scenario.title}</span>
        <span className="sp" />
        <button onClick={reset}>New</button>
        <button onClick={() => setShowSettings(true)}>⚙︎</button>
      </header>

      <main>
        {!turns.length && (
          <div className="empty">
            <h2>Bonjour 👋</h2>
            <p>Practice speaking French out loud. Press <b>Speak</b>, talk, then press again to send. Or let the tutor start.</p>
            <button className="primary" onClick={opener}>Start the conversation</button>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`bubble ${t.role}`}>
            <div>{t.text || "…"}</div>
            {t.role === "assistant" && t.text && <button className="mini" onClick={() => speak(t.text, s.tts, { lang: s.lang, rate: s.rate, voiceURI: s.voiceURI })}>🔊 replay</button>}
            {t.correction && <div className="fix">💡 {t.correction}</div>}
          </div>
        ))}
        <div ref={bottom} />
      </main>

      <footer>
        <div className="status">{status}</div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && busy === "idle") { respond(text.trim()); setText(""); } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="…or type in French" />
        </form>
        <button className={`mic ${busy}`} onClick={micAction}>{micLabel}</button>
      </footer>

      {showSettings && <SettingsPanel s={s} patch={patch} voices={frenchVoices()} onClose={() => setShowSettings(false)} />}
    </div>
  );
}
