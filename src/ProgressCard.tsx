export interface Activity { label: string; pct?: number; detail?: string }

const ICONS: Record<string, string> = { listening: "🎙️", thinking: "🧠", speaking: "🔊" };

/** Floating status card: determinate bar for downloads, animated bar for thinking/translating/responding. */
export function ProgressCard({ act, busy }: { act: Activity; busy: string }) {
  const determinate = act.pct !== undefined;
  if (busy === "idle" && !determinate) return null;
  const l = act.label.toLowerCase();
  const icon = determinate || /model/.test(l) ? "⬇️" : l.includes("translat") ? "🌐" : l.includes("transcrib") ? "✍️" : ICONS[busy] ?? "⏳";
  return (
    <div className={`pcard ${busy}`} role="status" aria-live="polite">
      <div className="prow">
        <span className="picon">{icon}</span>
        <div className="ptext">
          <div className="ptitle">{act.label}</div>
          {act.detail && <div className="pdetail">{act.detail}</div>}
        </div>
        {determinate && <div className="ppct">{Math.round(act.pct!)}%</div>}
      </div>
      <div className="pbar"><div className={determinate ? "pfill" : "pfill ind"} style={determinate ? { width: `${act.pct}%` } : undefined} /></div>
      {determinate && <div className="pnote">One-time download — cached for offline use.</div>}
    </div>
  );
}
