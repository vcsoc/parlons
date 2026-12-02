import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import type { ProviderConfig } from "./providers/types";
import { PRESETS } from "./providers";
import { SMALL_MODEL } from "./providers/builtin";
import { isPracticeLocale, type PracticeLocale } from "./tutor/languages";
import type { Exam, Level } from "./tutor/prompts";
import type { SttMode, TtsMode } from "./speech/engine";

export interface Settings {
  provider: ProviderConfig; preset: string;
  stt: SttMode; tts: TtsMode; voiceURI: string; rate: number; lang: PracticeLocale;
  exam: Exam; level: Level; scenario: string; portugueseScenario: string; nativeHelp: boolean; correct: boolean; autoListen: boolean;
}

export const DEFAULTS: Settings = {
  preset: "builtin",
  provider: { kind: "builtin", baseUrl: "", apiKey: "", model: Capacitor.getPlatform() === "android" ? SMALL_MODEL : PRESETS.builtin.model! },
  stt: Capacitor.isNativePlatform() ? "native" : "builtin", tts: "native", voiceURI: "", rate: 0.95, lang: "fr-CA",
  exam: "TEF", level: "B1", scenario: "free", portugueseScenario: "free", nativeHelp: true, correct: true, autoListen: false,
};

const KEY = "parlons.settings.v1";
export function useSettings() {
  const [s, set] = useState<Settings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<Settings> | null;
      return { ...DEFAULTS, ...saved, lang: isPracticeLocale(saved?.lang) ? saved.lang : DEFAULTS.lang };
    } catch { return DEFAULTS; }
  });
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(s)), [s]);
  return [s, (p: Partial<Settings>) => set((x) => ({ ...x, ...p }))] as const;
}
