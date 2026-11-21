/**
 * Stickers and emoji for every chat in XORR: club rooms and direct messages (2026-11-21, ported from Clashy).
 *
 * A sticker travels as its id, `pack/slot` (`perps/01`), in a message of kind `sticker`; the art ships inside the app
 * (`assets/stickers/<pack>/<slot>.webp`, catalogued in `packs.gen.ts` by `scripts/make-stickers.py`). A pack this build
 * does not have shows as "Sticker". Recents and favourites are per device (AsyncStorage).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { PACKS, type Pack, type Sticker } from './packs.gen';
import EMOJI from './emoji.json';
import { jumboCount } from './text';

export { PACKS };
export type { Pack, Sticker };
export type EmojiGroup = { key: string; name: string; list: [emoji: string, name: string, tags: string][] };
export const EMOJI_GROUPS = EMOJI as EmojiGroup[];

const BY_ID = new Map(PACKS.flatMap((p) => p.stickers.map((s) => [s.id, s] as const)));
export const packOf = (id: string) => PACKS.find((p) => p.id === id);
export const stickerById = (id: string | null | undefined) => (id ? BY_ID.get(id) : undefined);
export const STICKER_COUNT = BY_ID.size;

/** One line for chat lists and previews: "🐂 Sticker" instead of the id. */
export function stickerPreview(id: string): string {
  const s = BY_ID.get(id);
  return s ? `${s.emoji} Sticker` : 'Sticker';
}

export { backspace, jumboCount, STICKER_ID } from './text';

const ALL = PACKS.flatMap((p) => p.stickers);
const plain = (e: string) => e.replace(/️/g, '');

/** Stickers for what is being typed: one emoji finds stickers tagged with it; a short word finds captions and tags. */
export function suggestStickers(text: string, max = 12): Sticker[] {
  const t = text.trim();
  if (!t || t.length > 16) return [];
  if (jumboCount(t) === 1) return ALL.filter((s) => plain(s.emoji) === plain(t)).slice(0, max);
  const q = t.toLowerCase();
  if (q.length < 2) return [];
  return ALL.filter((s) => s.word.toLowerCase() === q || s.tags.split(' ').includes(q)).slice(0, max);
}

export function searchStickers(query: string): Sticker[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return PACKS.flatMap((p) => p.stickers.map((s) => ({ s, p })))
    .filter(({ s, p }) => s.word.toLowerCase().includes(q) || s.tags.includes(q) || s.emoji === query.trim() || p.name.toLowerCase().includes(q))
    .map(({ s }) => s);
}

export function searchEmoji(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: string[] = [];
  for (const g of EMOJI_GROUPS) for (const [e, name, tags] of g.list) if (name.includes(q) || tags.includes(q)) out.push(e);
  return out.slice(0, 160);
}

// Per-device memory: recently used stickers and emoji, and favourite stickers. A new snapshot object on every change,
// so a memoizing compiler never holds an old list.
const K = { stickers: 'xorr:stickers:recent', emoji: 'xorr:emoji:recent', favs: 'xorr:stickers:favs' } as const;
type Key = keyof typeof K;
type Memory = Readonly<Record<Key, readonly string[]>>;
let snapshot: Memory = { stickers: [], emoji: [], favs: [] };
const subs = new Set<() => void>();
let loaded = false;

async function load() {
  if (loaded) return;
  loaded = true;
  const next: Record<Key, string[]> = { stickers: [], emoji: [], favs: [] };
  await Promise.all(
    (Object.keys(K) as Key[]).map(async (k) => {
      try {
        const v: unknown = JSON.parse((await AsyncStorage.getItem(K[k])) ?? '[]');
        if (Array.isArray(v)) next[k] = v.filter((x): x is string => typeof x === 'string');
      } catch {
        // A fresh device, or storage it cannot read: start empty.
      }
    }),
  );
  snapshot = next;
  subs.forEach((f) => f());
}

function put(k: Key, list: string[]) {
  snapshot = { ...snapshot, [k]: list };
  AsyncStorage.setItem(K[k], JSON.stringify(list)).catch(() => undefined);
  subs.forEach((f) => f());
}

export const rememberSticker = (id: string) =>
  put('stickers', [id, ...snapshot.stickers.filter((x) => x !== id)].slice(0, 20));
export const rememberEmoji = (e: string) => put('emoji', [e, ...snapshot.emoji.filter((x) => x !== e)].slice(0, 32));
export const toggleFav = (id: string) =>
  put('favs', snapshot.favs.includes(id) ? snapshot.favs.filter((x) => x !== id) : [id, ...snapshot.favs].slice(0, 40));

function subscribe(f: () => void) {
  subs.add(f);
  void load();
  return () => {
    subs.delete(f);
  };
}

/** Live recents and favourites for the keyboard. */
export function useStickerMemory() {
  const mem = useSyncExternalStore(subscribe, () => snapshot);
  return {
    recent: mem.stickers.map((id) => BY_ID.get(id)).filter((s): s is Sticker => !!s),
    favs: mem.favs.map((id) => BY_ID.get(id)).filter((s): s is Sticker => !!s),
    favIds: new Set(mem.favs),
    recentEmoji: mem.emoji,
  };
}
