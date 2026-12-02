import { useEffect, useState } from "react";
import { useMetrics, type Comp } from "./metrics";
import type { Settings } from "./settings";
import { WHISPER_MODEL } from "./speech/engine";
import { PRACTICE_LANGUAGES } from "./tutor/languages";

function Spark({ data, max, color }: { data: number[]; max: number; color: string }) {
  const W = 300, H = 56, step = W / (data.length - 1);
  const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(H - 2 - (Math.min(v, max) / max) * (H - 4)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spark" preserveAspectRatio="none">
      <defs><linearGradient id={`g${color.slice(1)}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".5" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="grid" />)}
      <polygon points={`0,${H} ${pts.join(" ")} ${W},${H}`} fill={`url(#g${color.slice(1)})`} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

const estLLMmb = (id: string) => (/7B/i.test(id) ? 5200 : /3B/i.test(id) ? 2400 : 1100);

function describe(s: Settings): Record<Comp, { title: string; model: string; where: string; memMB: number | null; note?: string }> {
  const gpu = "gpu" in navigator;
  const pk = s.provider;
  return {
    stt: s.stt === "builtin"
      ? { title: "Hearing (STT)", model: WHISPER_MODEL, where: `On-device · ${gpu ? "WebGPU" : "WASM/CPU"}`, memMB: 300 }
      : { title: "Hearing (STT)", model: "Browser SpeechRecognition", where: "Browser/OS (may use cloud)", memMB: null },
    llm: pk.kind === "builtin"
      ? { title: "Brain (LLM)", model: pk.model, where: `On-device · ${gpu ? "WebGPU" : "unavailable"}`, memMB: estLLMmb(pk.model) }
      : { title: "Brain (LLM)", model: pk.model || "(none set)", where: `Remote · ${pk.baseUrl.replace(/^https?:\/\//, "").split("/")[0]}`, memMB: null, note: "Runs off this device" },
    tts: s.tts === "builtin"
      ? { title: "Voice (TTS)", model: PRACTICE_LANGUAGES[s.lang].mms, where: "On-device · WASM/CPU", memMB: 150 }
      : { title: "Voice (TTS)", model: s.voiceURI || `OS voice (${s.lang})`, where: "OS speech engine", memMB: null },
  };
}

const COLORS: Record<Comp, string> = { stt: "#22d3ee", llm: "#a78bfa", tts: "#34d399" };

export function EnginePanel({ s, open, onToggle }: { s: Settings; open: boolean; onToggle: () => void }) {
  const m = useMetrics();
  const d = describe(s);
  const [gpuName, setGpuName] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const a: any = await (navigator as any).gpu?.requestAdapter();
        const i = a?.info ?? (await a?.requestAdapterInfo?.());
        setGpuName(i ? [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "WebGPU adapter" : "No WebGPU");
      } catch { setGpuName("No WebGPU"); }
    })();
  }, []);
  const nav: any = navigator;
  const heap = m.heapMB[m.heapMB.length - 1];

  return (
    <>
      <aside className={`side ${open ? "open" : ""}`}>
        <h3>Engine &amp; resources <button className="mini" onClick={onToggle}>Close</button></h3>
        {(["stt", "llm", "tts"] as Comp[]).map((c) => {
          const cs = m.comps[c], info = d[c], busyNow = cs.busy[cs.busy.length - 1];
          const avg = cs.busy.reduce((a, b) => a + b, 0) / cs.busy.length;
          return (
            <section key={c} className="ecard">
              <div className="ehead">
                <b>{info.title}</b>
                <span className={`pill ${cs.active ? "on" : ""}`}>{cs.active ? "● working" : "idle"}</span>
              </div>
              <div className="emodel">{info.model}</div>
              <div className="ewhere">{info.where}</div>
              <div className="elabel">Activity <span>{Math.round(busyNow * 100)}% now · {Math.round(avg * 100)}% avg (60 s)</span></div>
              <Spark data={cs.busy} max={1} color={COLORS[c]} />
              <div className="elabel">Throughput <span>{cs.lastRate !== undefined ? `${cs.lastRate.toFixed(1)} ${cs.unit}` : "—"}</span></div>
              <Spark data={cs.rate} max={Math.max(1, ...cs.rate)} color={COLORS[c]} />
              <div className="estats">
                <div><i>Last latency</i>{cs.latencyMs !== undefined ? `${(cs.latencyMs / 1000).toFixed(2)} s` : "—"}</div>
                <div><i>Runs</i>{cs.runs}</div>
                <div><i>Model memory</i>{info.memMB ? `~${info.memMB >= 1000 ? (info.memMB / 1000).toFixed(1) + " GB" : info.memMB + " MB"}` : info.note ?? "n/a"}</div>
              </div>
            </section>
          );
        })}

        <section className="ecard">
          <div className="ehead"><b>This device</b></div>
          <div className="elabel">Browser JS heap <span>{m.heapLimitMB ? `${heap.toFixed(0)} / ${m.heapLimitMB.toFixed(0)} MB` : "not reported by this browser"}</span></div>
          {m.heapLimitMB ? <Spark data={m.heapMB} max={Math.max(50, ...m.heapMB) * 1.2} color="#f59e0b" /> : null}
          <div className="estats">
            <div><i>CPU threads</i>{nav.hardwareConcurrency ?? "?"}</div>
            <div><i>RAM (approx)</i>{nav.deviceMemory ? `${nav.deviceMemory}+ GB` : "?"}</div>
            <div><i>GPU</i>{gpuName || "…"}</div>
          </div>
          <p className="note">Browsers can't read real per-engine CPU/GPU/RAM. "Activity" is the share of time each engine was busy; model memory is an estimate (GPU/WASM memory isn't counted in the JS heap). A native build could show true figures.</p>
        </section>
      </aside>
    </>
  );
}
