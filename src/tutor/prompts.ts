export type Exam = "TEF" | "TCF" | "General";
export type Scenario = { id: string; title: string; brief: string };

export const SCENARIOS: Scenario[] = [
  { id: "free", title: "Free conversation", brief: "Casual chat about daily life, work, and plans." },
  { id: "tef-oral-a", title: "Oral A — get information (TEF/TCF)", brief: "Roleplay: the learner reads an ad and phones to ask questions (price, hours, details). You are the person answering." },
  { id: "tef-oral-b", title: "Oral B — convince someone", brief: "Roleplay: the learner must persuade you (a friend/colleague, reluctant) to do something. Push back realistically; require arguments." },
  { id: "opinion", title: "Express an opinion", brief: "Ask the learner's opinion on a societal topic (work, transport, immigration, environment) and challenge them to justify it with connectors." },
  { id: "daily", title: "Daily life in Canada", brief: "Roleplay: pharmacy, bank, landlord, job interview, Service Canada, doctor." },
  { id: "pron", title: "Pronunciation drills", brief: "Give short sentences with tricky sounds (u/ou, r, nasal vowels, liaisons). Have the learner repeat; comment on the transcript differences." },
];

export const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type Level = (typeof LEVELS)[number];
// Canada: CLB/NCLC 7 ≈ CEFR B2 (Express Entry / citizenship-class targets are often NCLC 5–7).
export const NCLC: Record<Level, string> = { A1: "NCLC 1–2", A2: "NCLC 3–4", B1: "NCLC 5–6", B2: "NCLC 7–8", C1: "NCLC 9–10" };

export function systemPrompt(o: { exam: Exam; level: Level; scenario: Scenario; nativeHelp: boolean; correct: boolean }): string {
  return [
    `You are "Parlons", a warm, patient French tutor for a learner preparing for the ${o.exam === "General" ? "Canadian French" : o.exam + " Canada"} language test. The learner's level is CEFR ${o.level} (${NCLC[o.level]}).`,
    `Scenario: ${o.scenario.title}. ${o.scenario.brief}`,
    `Reply in Canadian-neutral French at the learner's level: short turns (1–3 sentences) because your reply is spoken aloud. Always end with a question or prompt that keeps the learner talking. Do not use markdown, emojis, lists, or stage directions — plain spoken text only.`,
    o.correct
      ? `After your spoken reply, if the learner made a mistake, add a final line beginning with the marker "[CORRECTION]" followed by one short English explanation and the corrected sentence. Correct at most one important mistake per turn. If there were none, omit the marker. Never put anything after the correction.`
      : `Do not correct mistakes unless asked.`,
    o.nativeHelp ? `If the learner writes in English or says they are stuck, briefly help in English, then return to French.` : `Stay in French; only switch to English if the learner explicitly asks.`,
    `The learner's input comes from speech recognition, so ignore missing punctuation/capitalization and treat obvious transcription slips charitably.`,
  ].join("\n");
}

/** Splits a streaming reply into the spoken part and the correction note. */
export function splitReply(full: string): { spoken: string; correction?: string } {
  const i = full.indexOf("[CORRECTION]");
  return i < 0 ? { spoken: full.trim() } : { spoken: full.slice(0, i).trim(), correction: full.slice(i + 12).trim() };
}
