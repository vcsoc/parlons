import { useEffect, useMemo, useRef, useState } from "react";
import { makeProvider } from "./providers";
import type { ChatMessage } from "./providers/types";
import { Recorder, nativeListen, preparePlayback, speak, stopSpeaking, transcribe } from "./speech/engine";
import { SENTENCE, glossPrompt, norm, parseGloss, parseSuggestions, practiceScenarios, suggestPrompt, splitReply, splitSentences, systemPrompt, translatePrompt } from "./tutor/prompts";
import { Highlight } from "./Highlight";
import { EnginePanel } from "./EnginePanel";
import { ProgressCard, type Activity } from "./ProgressCard";
import { useSettings } from "./settings";
import { SettingsPanel } from "./SettingsPanel";
import { PRACTICE_LANGUAGES } from "./tutor/languages";

interface Turn { id: number; role: "user" | "assistant"; text: string; correction?: string; suggestions?: string[]; original?: string; hidden?: boolean; en?: string[]; enSug?: string[]; suggesting?: boolean; suggestFailed?: boolean }
interface Playing { id: number; sentence: number; frac: number; charIndex?: number }

let nextId = 1;

export function App() {
  const [s, patch] = useSettings();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [act, setAct] = useState<Activity>({ label: "Ready" });
  const setStatus = (label: string, pct?: number, detail?: string) => setAct({ label, pct, detail });
  const [busy, setBusy] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [showSettings, setShowSettings] = useState(false);
  const [panel, setPanel] = useState(() => localStorage.getItem("parlons.panel") === "1");
  const togglePanel = () => setPanel((p) => { localStorage.setItem("parlons.panel", p ? "0" : "1"); return !p; });
  const [text, setText] = useState("");
  const rec = useRef<Recorder | null>(null);
  const native = useRef<ReturnType<typeof nativeListen> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const history = useRef<ChatMessage[]>([]);
  const translating = useRef(false);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const say = (text: string, id?: number, sentence = 0, signal?: AbortSignal) =>
    speak(text, s.tts, { lang: s.lang, rate: s.rate, voiceURI: s.voiceURI }, setStatus,
      id === undefined ? undefined : (frac, charIndex) => setPlaying({ id, sentence, frac, charIndex }), signal)
      .finally(() => setPlaying((p) => (p && p.id === id && p.sentence === sentence ? null : p)));
  const voiceError = (e: unknown) => setStatus(`Voice error: ${e instanceof Error ? e.message : String(e)}`);
  async function replay(turn: Turn) {
    try { for (const [i, sx] of splitSentences(turn.text).entries()) await say(sx, turn.id, i); }
    catch (e) { voiceError(e); }
  }
  useEffect(() => {
    // Scrolling is optional; a WebView layout error must not take down the conversation.
    try { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }
    catch (error) { console.warn("Could not scroll the conversation", error); }
  }, [turns]);

  const language = PRACTICE_LANGUAGES[s.lang];
  const scenarios = practiceScenarios(language);
  const scenario = scenarios.find((x) => x.id === (language.whisper === "pt" ? s.portugueseScenario : s.scenario)) ?? scenarios[0];
  const system = useMemo(
    () => systemPrompt({ exam: s.exam, level: s.level, scenario, nativeHelp: s.nativeHelp, correct: s.correct, language }),
    [s.exam, s.level, scenario, s.nativeHelp, s.correct, language],
  );

  /** Generates practical answers (FR + EN) for a tutor message. Tolerant of sloppy small-model output. */
  async function suggest(id: number, tutorText: string) {
    const upd = (p: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)));
    upd({ suggesting: true, suggestFailed: false });
    try {
      const prov = makeProvider(s.provider, setStatus);
      let ps = parseSuggestions(await prov.chat([{ role: "system", content: suggestPrompt(s.level, language) }, { role: "user", content: tutorText }], () => {}));
      if (!ps.length) throw new Error("no suggestions parsed");
      if (ps.some((q) => !q.en)) {
        const o = await prov.chat([{ role: "system", content: glossPrompt(language) }, { role: "user", content: ps.map((q, i) => `${i + 1}. ${q.fr}`).join("\n") }], () => {});
        const g = parseGloss(o, ps.length);
        ps = ps.map((q, i) => ({ fr: q.fr, en: q.en || g?.[i] || "" }));
      }
      upd({ suggesting: false, suggestions: ps.map((q) => q.fr), enSug: ps.map((q) => q.en) });
    } catch { upd({ suggesting: false, suggestFailed: true }); }
  }

  async function respond(userText: string, original?: string, hidden = false, translatedTurn?: number, initialVoiceError?: string) {
    const aId = nextId++;
    const learner: Turn = { id: nextId++, role: "user", text: userText, original, hidden };
    setTurns((t) => [...(translatedTurn === undefined ? [...t, learner] : t), { id: aId, role: "assistant", text: "" }]);
    history.current.push({ role: "user", content: userText });
    setBusy("thinking"); setStatus("Waiting for the tutor…");
    abort.current = new AbortController();
    const provider = makeProvider(s.provider, (...progress) => { if (!request.signal.aborted) setStatus(...progress); });
    let buf = "", full = "", inCorrection = false, tokens = 0, loopStopped = false;
    const spokenKeys = new Set<string>();
    const request = abort.current;
    const signal = request.signal;
    let chain = Promise.resolve(), sIdx = 0, voiceFailed = false;
    let playbackError: unknown;
    const enqueue = (sentence: string) => {
      const k = norm(sentence);
      if (spokenKeys.has(k) || sIdx >= 5) { loopStopped = true; request.abort(); return; } // runaway/repeating output: cut it off
      spokenKeys.add(k);
      const i = sIdx++;
      chain = chain.then(async () => {
        if (voiceFailed || (signal.aborted && !loopStopped)) return;
        try { await say(sentence, aId, i, loopStopped ? undefined : signal); }
        catch (e) { voiceFailed = true; playbackError = e; }
      });
    };
    try {
      await provider.chat([{ role: "system", content: system }, ...history.current], (tok) => {
        if (signal.aborted) return;
        full += tok; tokens++;
        setAct({ label: "Building response", detail: `${tokens} tokens` });
        if (loopStopped) return;
        const { spoken, correction, suggestions } = splitReply(full);
        setTurns((t) => t.map((x) => (x.id === aId ? { ...x, text: spoken, correction, suggestions } : x)));
        if (inCorrection) return;
        buf += tok;
        const k = buf.search(/\[(CORRECTION|SUGGESTIONS)\]/);
        if (k >= 0) { buf = buf.slice(0, k); inCorrection = true; }
        let m;
        while ((m = SENTENCE.exec(buf)) && (inCorrection || buf.length > m[0].length)) {
          setBusy("speaking"); enqueue(m[1]); buf = buf.slice(m[0].length);
        }
      }, signal);
      if (signal.aborted && !loopStopped) return;
      if (buf.trim() && !loopStopped) { setBusy("speaking"); enqueue(buf); }
      history.current.push({ role: "assistant", content: full });
      // English gloss, one line per spoken sentence (shown under the French, highlighted in sync).
      const { spoken: finalSpoken, suggestions: sug = [] } = splitReply(full);
      const frSents = splitSentences(finalSpoken), all = [...frSents, ...sug];
      // Sequential follow-ups (an on-device engine can't run two generations at once):
      // 1) English gloss under the French, 2) practical suggested answers to read back.
      const lastTutor = finalSpoken;
      void (async () => {
        try {
          if (all.length) {
            const o = await makeProvider(s.provider, setStatus).chat([{ role: "system", content: glossPrompt(language) }, { role: "user", content: all.map((x, i) => `${i + 1}. ${x}`).join("\n") }], () => {});
            const g = parseGloss(o, all.length);
            const en = g ? g.slice(0, frSents.length) : [o.trim()], enSug = g ? g.slice(frSents.length) : undefined;
            setTurns((t) => t.map((x) => (x.id === aId ? { ...x, en, enSug } : x)));
          }
          if (!signal.aborted && !sug.length && lastTutor) await suggest(aId, lastTutor);
        } catch { setTurns((t) => t.map((x) => (x.id === aId ? { ...x, suggesting: false } : x))); }
      })();
      await chain;
      if (!signal.aborted || loopStopped) {
        if (voiceFailed) voiceError(playbackError);
        else if (initialVoiceError) setStatus(initialVoiceError);
        else setStatus("Your turn");
      }
    } catch (e: any) {
      if (!full && abort.current?.signal === signal) {
        setTurns((turns) => turns.filter((turn) => turn.id !== aId && !(hidden && turn.hidden)));
        if (history.current.at(-1)?.content === userText) history.current.pop();
      }
      if (loopStopped && abort.current?.signal === signal) setStatus("Your turn");
      else if (!signal.aborted) setStatus(`Error: ${e.message}`);
    } finally {
      if (abort.current?.signal === signal) {
        setBusy("idle");
        if (s.autoListen && (full || loopStopped) && (!signal.aborted || loopStopped)) void startListening();
      }
    }
  }

  async function startListening(translate = false) {
    stopSpeaking();
    translating.current = translate;
    const lang = translate ? "en-US" : s.lang;
    try {
      setBusy("listening"); setStatus("Listening… tap to send");
      if (s.stt === "native") {
        const session = native.current = nativeListen(lang);
        void session.result.catch((e: Error) => {
          if (native.current !== session) return;
          native.current = null;
          setBusy("idle");
          setStatus(`Mic error: ${e.message}`);
        });
      } else { rec.current = new Recorder(); await rec.current.start(); }
    } catch (e: any) { setBusy("idle"); setStatus(`Mic error: ${e.message}`); }
  }

  async function stopListening() {
    const task = abort.current = new AbortController();
    try {
      setStatus("Transcribing…"); setBusy("thinking");
      let said = "";
      if (s.stt === "native") {
        const session = native.current;
        native.current = null;
        session?.stop();
        said = await session?.result ?? "";
      }
      else said = await transcribe(await rec.current!.stop(), "", translating.current ? "en" : language.whisper, setStatus, task.signal);
      if (task.signal.aborted) return;
      if (!said) { setBusy("idle"); setStatus("Didn't catch that — try again"); return; }
      if (translating.current) {
        setStatus("Translating…");
        const fr = (await makeProvider(s.provider, setStatus).chat(
          [{ role: "system", content: translatePrompt(s.level, language) }, { role: "user", content: said }], () => {}, task.signal)).trim();
        if (task.signal.aborted) return;
        if (!fr) throw new Error("The tutor returned an empty translation. Try again.");
        const id = nextId++;
        setTurns((turns) => [...turns, { id, role: "user", text: fr, original: said }]);
        setBusy("speaking"); setStatus("Say it after me…");
        let warning: string | undefined;
        try { await say(fr, id, 0, task.signal); }
        catch (error) {
          if (task.signal.aborted) return;
          console.warn("Translation voice unavailable", error);
          warning = "Voice error: Could not play the translation. You can still read it above.";
        }
        if (!task.signal.aborted) await respond(fr, said, false, id, warning);
      } else await respond(said);
    } catch (e: any) { if (!task.signal.aborted) { setBusy("idle"); setStatus(`Error: ${e.message}`); } }
  }

  function interrupt() { abort.current?.abort(); stopSpeaking(); setBusy("idle"); setStatus("Stopped"); }
  function reset() {
    native.current?.stop();
    native.current = null;
    rec.current?.cancel();
    rec.current = null;
    interrupt();
    abort.current = null;
    setPlaying(null);
    setTurns([]);
    history.current = [];
  }
  async function opener() {
    if (turns.length || busy !== "idle") return;
    await respond(language.opener, undefined, true);
  }

  const micAction = busy === "listening" ? stopListening : busy === "idle" ? () => startListening(false) : interrupt;
  const micLabel = { idle: "🎤 Speak", listening: "⏹ Send", thinking: "✋ Stop", speaking: "✋ Stop" }[busy];

  return (
    <div className="shell" onClickCapture={() => preparePlayback(s.tts)} onKeyDownCapture={() => preparePlayback(s.tts)}>
    <div className="app">
      <header>
        <strong>Parlons</strong>
        <span className="tag">{language.whisper === "fr" ? s.exam : language.label} · {s.level} · {scenario.title}</span>
        <span className="sp" />
        <button onClick={reset}>New</button>
        <button onClick={togglePanel} aria-expanded={panel} aria-label="Engine and resources" title="Engine & resources">📊</button>
        <button onClick={() => setShowSettings(true)} aria-label="Settings">⚙︎</button>
      </header>

      <main>
        {!turns.length && (
          <div className="empty">
            <h2>{language.greeting} 👋</h2>
            <p>Practice speaking {language.name} out loud. Press <b>Speak</b>, talk, then press again to send. Or let the tutor start.</p>
            <button className="primary" onClick={opener}>Start the conversation</button>
          </div>
        )}
        {turns.filter((x) => !x.hidden).map((t) => {
          const fr = t.role === "assistant" ? splitSentences(t.text) : [t.text];
          return (
            <div key={t.id} className={`bubble ${t.role}`}>
              {!t.text && "…"}
              {fr.map((sx, i) => {
                const on = playing?.id === t.id && playing.sentence === i ? playing : null;
                const en = t.en && t.en.length === fr.length ? t.en[i] : undefined;
                const pos = on ? (on.charIndex ?? Math.floor(on.frac * sx.length)) : undefined;
                return (
                  <div key={i} className={`sent ${on ? "active" : ""}`}>
                    <div className="line">
                      {(t.role === "assistant" || t.original) && <button className="spk" title="Play this sentence" onClick={() => { void say(sx, t.id, i).catch(voiceError); }}>🔊</button>}
                      <div>
                        <div><Highlight text={sx} pos={pos} /></div>
                        {en && <div className="en"><Highlight text={en} pos={on ? Math.floor((pos! / sx.length) * en.length) : undefined} /></div>}
                      </div>
                    </div>
                  </div>
                );
              })}
              {t.suggestFailed && !t.suggestions?.length && <div className="sugs"><div className="sugh">Couldn't generate suggestions. <button className="mini" onClick={() => suggest(t.id, t.text)}>Try again</button></div></div>}
              {t.suggesting && !t.suggestions?.length && <div className="sugs"><div className="sugh">Preparing suggested answers…</div></div>}
              {t.suggestions && t.suggestions.length > 0 && (
                <div className="sugs">
                  <div className="sugh">Try saying (read it back):</div>
                  {t.suggestions.map((sx, j) => {
                    const on = playing?.id === t.id && playing.sentence === 100 + j ? playing : null;
                    const en = t.enSug?.[j];
                    const pos = on ? (on.charIndex ?? Math.floor(on.frac * sx.length)) : undefined;
                    return (
                      <div key={j} className="line sug">
                        <button className="spk" title="Hear this answer" onClick={() => { void say(sx, t.id, 100 + j).catch(voiceError); }}>🔊</button>
                        <div>
                          <div><Highlight text={sx} pos={pos} /></div>
                          {en && <div className="en"><Highlight text={en} pos={on ? Math.floor((pos! / sx.length) * en.length) : undefined} /></div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {t.role === "assistant" && t.en && t.en.length !== fr.length && <div className="en">{t.en.join(" ")}</div>}
              {t.original && <div className="orig">🇬🇧 {t.original}</div>}
              {t.role === "assistant" && t.text && <button className="mini" onClick={() => replay(t)}>🔊 replay</button>}
              {t.correction && <div className="fix">💡 {t.correction}</div>}
            </div>
          );
        })}
        <div ref={bottom} />
      </main>

      <footer>
        <ProgressCard act={act} busy={busy} />
        <div className={`status${/^(Error|Mic error|Voice error):/.test(act.label) ? " problem" : ""}`} role={busy === "idle" ? "status" : undefined}>{act.label}</div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && busy === "idle") { respond(text.trim()); setText(""); } }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Type in ${language.name}…`} />
        </form>
        {busy === "idle" && <button onClick={() => startListening(true)} title={`Speak English, hear it in ${language.name}`}>🌐 EN→{language.short}</button>}
        <button className={`mic ${busy}`} onClick={micAction}>{micLabel}</button>
      </footer>

      {showSettings && <SettingsPanel s={s} patch={(changes) => {
        if (changes.lang && changes.lang !== s.lang) {
          reset();
          setText("");
          patch({ ...changes, voiceURI: "" });
          setStatus("Ready");
        } else patch(changes);
      }} onClose={() => setShowSettings(false)} />}
    </div>
    <EnginePanel s={s} open={panel} onToggle={togglePanel} />
    </div>
  );
}
