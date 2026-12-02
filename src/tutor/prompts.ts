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
    `Reply in Canadian-neutral French at the learner's level: at most 3 short sentences because your reply is spoken aloud. Ask exactly ONE question, once, as the last spoken sentence. Never repeat a sentence or a question. Do not use markdown, emojis, lists, or stage directions — plain spoken text only.`,
    o.correct
      ? `After your spoken reply, if the learner made a mistake, add a final line beginning with the marker "[CORRECTION]" followed by one short English explanation and the corrected sentence. Correct at most one important mistake per turn. If there were none, omit the marker. Never put anything after the correction.`
      : `Do not correct mistakes unless asked.`,
    o.nativeHelp ? `If the learner writes in English or says they are stuck, briefly help in English, then return to French.` : `Stay in French; only switch to English if the learner explicitly asks.`,
    `The learner's input comes from speech recognition, so ignore missing punctuation/capitalization and treat obvious transcription slips charitably.`,
  ].join("\n");
}

export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Drops repeated sentences (small models sometimes loop). Keeps first occurrences, in order. */
export function dedupeSentences(text: string): string {
  const seen = new Set<string>();
  return splitSentences(text).filter((x) => { const k = norm(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }).join(" ");
}

const MARK = /\[(CORRECTION|SUGGESTIONS)\]/;
/** Splits a streaming reply into the spoken part, correction note, and suggested answers. */
export function splitReply(full: string): { spoken: string; correction?: string; suggestions?: string[] } {
  const sIdx = full.indexOf("[SUGGESTIONS]"), cIdx = full.indexOf("[CORRECTION]");
  const first = [sIdx, cIdx].filter((i) => i >= 0).sort((a, b) => a - b)[0];
  const spoken = dedupeSentences(first === undefined ? full : full.slice(0, first));
  let correction: string | undefined, suggestions: string[] | undefined;
  if (cIdx >= 0) correction = full.slice(cIdx + 12, sIdx > cIdx ? sIdx : undefined).trim() || undefined;
  if (sIdx >= 0) {
    const seen = new Set<string>();
    suggestions = full.slice(sIdx + 13, cIdx > sIdx ? cIdx : undefined).split("\n")
      .map((l) => l.trim().replace(/^[-*•\d.)\s"«]+/, "").replace(/["»]+$/, "").trim())
      .filter((l) => { const k = norm(l); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  }
  return { spoken, correction, suggestions };
}
export const hasMarker = (s: string) => MARK.test(s);

export const translatePrompt = (level: string) =>
  `You are a translator. Translate the user's English into natural spoken Canadian French at CEFR ${level}-appropriate wording where possible. Output ONLY the French translation, no quotes, no notes.`;

export const SENTENCE = /^(.+?[.!?…]+["»)]?)(\s+|$)/s;
/** Same splitter used for streaming TTS, so sentence i here == sentence i spoken. */
export function splitSentences(text: string): string[] {
  const out: string[] = []; let rest = text.trim(), m;
  while ((m = SENTENCE.exec(rest))) { out.push(m[1]); rest = rest.slice(m[0].length); }
  if (rest.trim()) out.push(rest.trim());
  return out;
}
export const glossPrompt =
  `Translate each numbered French line into natural English. Output exactly the same number of lines, same numbering ("1. ...", "2. ..."), nothing else.`;
export function parseGloss(out: string, n: number): string[] | null {
  const lines = out.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^\d+[.)]\s*/, ""));
  return lines.length === n ? lines : null;
}

export const suggestPrompt = (level: string) =>
  `You help a French learner (CEFR ${level}) practise speaking. Given the tutor's last message, write 2 short, natural answers the learner could say in reply: first person, one sentence each, in French, simple words.
Output exactly 2 lines, each: French answer || English translation
Example:
Je vais bien, merci. || I'm fine, thank you.
J'habite à Toronto. || I live in Toronto.
No numbering, no other text.`;

/** Tolerant parser: accepts "fr || en", "fr | en", "fr (en)", "fr - en", or French-only lines (en = ""). */
export function parseSuggestions(out: string): { fr: string; en: string }[] {
  const clean = (x: string) => x.trim().replace(/^[-*•\d.)\s"«]+/, "").replace(/["»\s]+$/, "").trim();
  const res: { fr: string; en: string }[] = [];
  for (const line of out.split("\n")) {
    const l = line.trim();
    if (!l || /:\s*$/.test(l) || !/\p{L}/u.test(l)) continue;
    let fr = l, en = "", m: RegExpMatchArray | null;
    if (l.includes("||")) [fr, en] = l.split("||");
    else if (l.includes(" | ")) [fr, en] = l.split(" | ");
    else if ((m = l.match(/^(.+?)\s*\(([^()]+)\)\s*$/))) [fr, en] = [m[1], m[2]];
    else if ((m = l.match(/^(.+?)\s+[-–—]\s+(.+)$/))) [fr, en] = [m[1], m[2]];
    fr = clean(fr); en = clean(en);
    if (fr.length > 2) res.push({ fr, en });
  }
  return res.slice(0, 3);
}
