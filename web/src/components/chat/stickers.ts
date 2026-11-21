/**
 * Sticker packs on the web (2026-11-21): the phone's packs (`src/stickers/spec.json`), read from a generated copy in
 * `src/lib/stickers.gen.json`, with the art in `public/stickers/<pack>/<slot>.webp`. A sticker travels as its id,
 * `pack/slot`, the same on both apps; an id this build has no art for shows as a plain "Sticker".
 */
import GEN from "@/lib/stickers.gen.json";

export type Sticker = { id: string; pack: string; word: string; emoji: string };
export type Pack = { id: string; name: string; cover: string; stickers: Sticker[] };

export const PACKS: Pack[] = (GEN as { packs: Pack[] }).packs;
const BY_ID = new Map(PACKS.flatMap((p) => p.stickers.map((s) => [s.id, s] as const)));

export const stickerById = (id: string | null | undefined) => (id ? BY_ID.get(id.trim()) ?? null : null);
export const stickerSrc = (id: string) => `/stickers/${id}.webp`;
export const packOf = (id: string) => PACKS.find((p) => p.id === id) ?? null;

export function searchStickers(q: string): Sticker[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return PACKS.flatMap((p) => p.stickers.filter((x) => x.word.toLowerCase().includes(s) || x.emoji === q.trim() || p.name.toLowerCase().includes(s)));
}

/* Recently sent stickers and emoji, per browser (a convenience; an empty list when storage is blocked). */
const RECENT = { stickers: "xorr:chat:recent-stickers", emoji: "xorr:chat:recent-emoji" } as const;
export function recent(kind: keyof typeof RECENT): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECENT[kind]) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function remember(kind: keyof typeof RECENT, value: string) {
  try {
    const list = [value, ...recent(kind).filter((x) => x !== value)].slice(0, kind === "emoji" ? 32 : 20);
    window.localStorage.setItem(RECENT[kind], JSON.stringify(list));
  } catch {
    // Storage blocked: nothing remembered.
  }
}
