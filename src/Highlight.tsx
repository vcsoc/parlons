/** Renders text with the word at char position `pos` highlighted (pos undefined = no highlight). */
export function Highlight({ text, pos }: { text: string; pos?: number }) {
  if (pos === undefined) return <>{text}</>;
  const parts = text.split(/(\s+)/);
  let off = 0, hit = -1;
  const starts = parts.map((p) => { const s = off; off += p.length; return s; });
  for (let i = 0; i < parts.length; i++) if (!/^\s+$/.test(parts[i]) && starts[i] + parts[i].length > pos) { hit = i; break; }
  if (hit < 0) hit = parts.length - 1;
  return <>{parts.map((p, i) => (i === hit ? <mark key={i}>{p}</mark> : p))}</>;
}
