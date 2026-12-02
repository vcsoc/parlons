import { useSyncExternalStore } from "react";

/** Lightweight instrumentation. Browsers don't expose per-component CPU/GPU/RAM, so we measure what we can:
 *  busy-time (duty cycle) and throughput per engine, plus global JS heap where the browser reports it. */
export type Comp = "stt" | "llm" | "tts";
const N = 120, TICK = 500; // 60 s window

interface CompState { active: boolean; busy: number[]; rate: number[]; lastRate?: number; unit?: string; latencyMs?: number; runs: number }
export interface Snapshot { comps: Record<Comp, CompState>; heapMB: number[]; heapLimitMB?: number }

const mk = (): CompState => ({ active: false, busy: Array(N).fill(0), rate: Array(N).fill(0), runs: 0 });
const internal = {
  stt: { count: 0, since: 0 as number | null, ms: 0 }, llm: { count: 0, since: 0 as number | null, ms: 0 }, tts: { count: 0, since: 0 as number | null, ms: 0 },
};
let snap: Snapshot = { comps: { stt: mk(), llm: mk(), tts: mk() }, heapMB: Array(N).fill(0) };
const subs = new Set<() => void>();
const emit = (next: Snapshot) => { snap = next; subs.forEach((f) => f()); };
const push = (a: number[], v: number) => [...a.slice(1), v];

export const metrics = {
  begin(c: Comp) {
    const i = internal[c];
    if (i.count++ === 0) i.since = performance.now();
    emit({ ...snap, comps: { ...snap.comps, [c]: { ...snap.comps[c], active: true } } });
  },
  end(c: Comp, r?: { rate?: number; unit?: string; latencyMs?: number }) {
    const i = internal[c], now = performance.now();
    if (--i.count <= 0) { i.count = 0; if (i.since !== null) i.ms += now - i.since; i.since = null; }
    const cs = snap.comps[c];
    emit({ ...snap, comps: { ...snap.comps, [c]: {
      ...cs, active: i.count > 0, runs: cs.runs + 1,
      lastRate: r?.rate ?? cs.lastRate, unit: r?.unit ?? cs.unit, latencyMs: r?.latencyMs ?? cs.latencyMs,
    } } });
  },
  subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); },
  get: () => snap,
};

setInterval(() => {
  const now = performance.now();
  const comps = { ...snap.comps };
  (Object.keys(internal) as Comp[]).forEach((c) => {
    const i = internal[c];
    if (i.since !== null) { i.ms += now - i.since; i.since = now; }
    const frac = Math.min(1, i.ms / TICK); i.ms = 0;
    const cs = comps[c];
    comps[c] = { ...cs, busy: push(cs.busy, frac), rate: push(cs.rate, frac > 0 ? cs.lastRate ?? 0 : 0) };
  });
  const mem = (performance as any).memory; // Chromium only: JS heap, not GPU/WASM
  emit({ comps, heapMB: push(snap.heapMB, mem ? mem.usedJSHeapSize / 1048576 : 0), heapLimitMB: mem ? mem.jsHeapSizeLimit / 1048576 : undefined });
}, TICK);

export const useMetrics = () => useSyncExternalStore(metrics.subscribe, metrics.get);
