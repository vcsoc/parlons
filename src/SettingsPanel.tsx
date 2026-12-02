import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { clearModels, requestPersistence, storageInfo } from "./storage";
import { BUILTIN_MODELS, SMALL_MODEL } from "./providers/builtin";
import { PRESETS, makeProvider } from "./providers";
import type { Settings } from "./settings";
import { practiceVoices, type VoiceOption } from "./speech/engine";
import { isPracticeLocale, PRACTICE_LANGUAGES, sameLanguage } from "./tutor/languages";
import { LEVELS, NCLC, practiceScenarios } from "./tutor/prompts";

type P = (p: Partial<Settings>) => void;

export function SettingsPanel({ s, patch, onClose }: { s: Settings; patch: P; onClose: () => void }) {
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const language = PRACTICE_LANGUAGES[s.lang];
  const french = language.whisper === "fr";
  useEffect(() => {
    let active = true;
    const load = () => { void practiceVoices(s.lang).then((v) => { if (active) setVoices(v); }).catch(() => {}); };
    load();
    const synth = globalThis.speechSynthesis;
    synth?.addEventListener("voiceschanged", load);
    return () => { active = false; synth?.removeEventListener("voiceschanged", load); };
  }, [s.lang]);
  const [test, setTest] = useState("");
  const [testing, setTesting] = useState(false);
  const [store, setStore] = useState<{ usedMB: number; quotaMB: number; persisted: boolean } | null>(null);
  const refresh = () => storageInfo().then(setStore);
  useEffect(() => { requestPersistence().then(refresh); }, []);
  const pc = s.provider;
  const setProv = (p: Partial<typeof pc>) => patch({ provider: { ...pc, ...p } });

  function choosePreset(id: string) {
    const p = PRESETS[id];
    patch({ preset: id, provider: { kind: p.kind!, baseUrl: p.baseUrl ?? "", apiKey: id === s.preset ? pc.apiKey : "", model: id === "builtin" && Capacitor.getPlatform() === "android" ? SMALL_MODEL : p.model ?? "" } });
  }
  async function testConn() {
    if (testing) return;
    setTesting(true);
    setTest("Testing…");
    try { const r = await makeProvider(pc, (l, pct, detail) => setTest([l, pct !== undefined ? `${Math.round(pct)}%` : undefined, detail].filter(Boolean).join(" · "))).chat([{ role: "user", content: `Greet me in five words in ${language.variety}.` }], () => {}); setTest(`✅ ${r.slice(0, 80)}`); }
    catch (e: any) { setTest(`❌ ${e.message}`); }
    finally { setTesting(false); }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel" onClick={(e) => e.stopPropagation()}>
        <h3>Settings <button className="mini" onClick={onClose}>Close</button></h3>

        <h4>Practice</h4>
        <label>Practice language <select value={s.lang} onChange={(e) => { const value = e.target.value; if (isPracticeLocale(value)) patch({ lang: value }); }}>
          {Object.entries(PRACTICE_LANGUAGES).map(([id, profile]) => <option key={id} value={id}>{profile.label}</option>)}
        </select></label>
        {french && <label>Test <select value={s.exam} onChange={(e) => patch({ exam: e.target.value as Settings["exam"] })}><option>TEF</option><option>TCF</option><option>General</option></select></label>}
        <label>Level <select value={s.level} onChange={(e) => patch({ level: e.target.value as Settings["level"] })}>{LEVELS.map((l) => <option key={l} value={l}>{l}{french ? ` (${NCLC[l]})` : ""}</option>)}</select></label>
        <label>Scenario <select value={french ? s.scenario : s.portugueseScenario} onChange={(e) => patch(french ? { scenario: e.target.value } : { portugueseScenario: e.target.value })}>{practiceScenarios(language).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
        <label className="row"><input type="checkbox" checked={s.correct} onChange={(e) => patch({ correct: e.target.checked })} /> Give corrections</label>
        <label className="row"><input type="checkbox" checked={s.nativeHelp} onChange={(e) => patch({ nativeHelp: e.target.checked })} /> Allow English help</label>
        <label className="row"><input type="checkbox" checked={s.autoListen} onChange={(e) => patch({ autoListen: e.target.checked })} /> Auto-listen after tutor speaks</label>

        <h4>Brain (LLM)</h4>
        <label>Provider <select value={s.preset} onChange={(e) => choosePreset(e.target.value)}>{Object.entries(PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select></label>
        {pc.kind === "builtin" ? (
          <label>Model <select value={pc.model} onChange={(e) => setProv({ model: e.target.value })}>{BUILTIN_MODELS.map((m) => <option key={m.id} value={m.id}>{m.id} — {m.note}</option>)}</select></label>
        ) : (<>
          <label>Base URL <input value={pc.baseUrl} onChange={(e) => setProv({ baseUrl: e.target.value })} /></label>
          <label>API key <input type="password" value={pc.apiKey} onChange={(e) => setProv({ apiKey: e.target.value })} placeholder="not needed for local" /></label>
          <label>Model <input value={pc.model} onChange={(e) => setProv({ model: e.target.value })} /></label>
        </>)}
        <button onClick={testConn} disabled={testing}>Test connection</button> <span className="note" role="status">{test}</span>
        {pc.kind === "builtin" && <p className="note">The built-in tutor requires compatible WebGPU and a large first download. A connected provider does not download a tutor model to this device.</p>}

        <h4>Hearing (speech → text)</h4>
        <label>Engine <select value={s.stt} onChange={(e) => patch({ stt: e.target.value as any })}><option value="builtin">Built-in Whisper (offline)</option><option value="native">Device / browser recognition</option></select></label>
        <h4>Voice (text → speech)</h4>
        <label>Engine <select value={s.tts} onChange={(e) => patch({ tts: e.target.value as any })}><option value="native">Device voices (best quality)</option><option value="builtin">Built-in MMS {language.name} (offline)</option></select></label>
        {s.tts === "native" && <label>Voice <select value={s.voiceURI} onChange={(e) => patch({ voiceURI: e.target.value })}><option value="">Auto ({s.lang} preferred)</option>{voices.filter((v) => sameLanguage(v.lang, s.lang)).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}</select></label>}
        <label>Speed {s.rate.toFixed(2)} <input type="range" min="0.5" max="1.3" step="0.05" value={s.rate} onChange={(e) => patch({ rate: +e.target.value })} /></label>
        {!french && s.tts === "builtin" && <p className="note">The built-in Portuguese voice does not distinguish regional accents. For a specific accent, use a matching device voice.</p>}
        <h4>Downloaded models</h4>
        <p className="note">{store ? `Using ${store.usedMB.toFixed(0)} MB of ${(store.quotaMB / 1024).toFixed(1)} GB · ${store.persisted ? "✅ protected from automatic cleanup" : "⚠️ browser may clear it when space is low"}` : "…"}</p>
        <button onClick={async () => { if (confirm("Delete all downloaded models? They'll download again next time.")) { await clearModels(); refresh(); } }}>Clear downloaded models</button>
        <p className="note">Models download on first use and are cached for offline use. API keys stay on this device.</p>
      </div>
    </div>
  );
}
