/**
 * How well `text` matches what was typed, for Find and the desktop palette: a prefix beats a word start beats a
 * substring, and nothing typed matches everything. 0 is no match.
 */
export function findScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  if (t.startsWith(q)) return 3;
  if (t.split(/[\s/-]+/).some((w) => w.startsWith(q))) return 2;
  return t.includes(q) ? 1 : 0;
}
