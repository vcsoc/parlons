export const PRACTICE_LANGUAGES = {
  "fr-CA": { label: "Français (Canada)", name: "French", variety: "Canadian French", whisper: "fr", mms: "Xenova/mms-tts-fra", greeting: "Bonjour", opener: "Bonjour ! Commençons.", short: "FR" },
  "fr-FR": { label: "Français (France)", name: "French", variety: "European French", whisper: "fr", mms: "Xenova/mms-tts-fra", greeting: "Bonjour", opener: "Bonjour ! Commençons.", short: "FR" },
  "pt-BR": { label: "Português (Brasil)", name: "Portuguese", variety: "Brazilian Portuguese", whisper: "pt", mms: "Xenova/mms-tts-por", greeting: "Olá", opener: "Olá! Vamos praticar.", short: "PT" },
  "pt-PT": { label: "Português (Portugal)", name: "Portuguese", variety: "European Portuguese", whisper: "pt", mms: "Xenova/mms-tts-por", greeting: "Olá", opener: "Olá! Vamos praticar.", short: "PT" },
} as const;

export type PracticeLocale = keyof typeof PRACTICE_LANGUAGES;
export type PracticeLanguage = (typeof PRACTICE_LANGUAGES)[PracticeLocale];
export type SpeechLanguage = PracticeLanguage["whisper"] | "en";

export function isPracticeLocale(value: unknown): value is PracticeLocale {
  return typeof value === "string" && Object.hasOwn(PRACTICE_LANGUAGES, value);
}

export function sameLanguage(voiceLocale: string, practiceLocale: PracticeLocale): boolean {
  return voiceLocale.toLowerCase().split(/[-_]/)[0] === PRACTICE_LANGUAGES[practiceLocale].whisper;
}
