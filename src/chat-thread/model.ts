/**
 * What the chat thread draws, whatever room it is in (2026-11-21): a club room and a direct conversation both turn their
 * server messages into `ThreadMessage`s, and the thread lays them out the same way. Pure, so the layout rules are tested.
 */

export type ThreadReaction = { emoji: string; count: number; mine: boolean };

export type ThreadAuthor = {
  /** Stable per person: their wallet. Picks their name colour. */
  key: string;
  name: string;
  wallet?: string;
  /** Owner, Caller or Agent, beside the name in a club. */
  badge?: string | null;
  /** An agent posted it: the thread draws the agent mascot instead of the wallet mark. */
  agent?: boolean;
};

export type ThreadReply = { id: number | string; name: string; text: string; stickerId?: string | null };

export type ThreadMessage = {
  id: number | string;
  kind: 'text' | 'sticker' | 'call' | 'system';
  /** The words, or a sticker's `pack/slot` id. */
  text: string;
  /** Milliseconds since the epoch. */
  at: number;
  mine: boolean;
  author: ThreadAuthor;
  replyTo?: ThreadReply | null;
  reactions: ThreadReaction[];
  /** Mine only: sent (one check) or read (two). Null where the room has no receipts. */
  ticks?: 'sent' | 'seen' | null;
};

/** Two messages from one person this close together read as one run: one tail, one name, one avatar. */
export const RUN_GAP_MS = 5 * 60_000;

export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const dayKey = (ms: number) => new Date(ms).toDateString();

/** "Today", "Yesterday", or "Mon, Nov 17". */
export function dayLabel(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export type Placement = { newDay: boolean; firstOfRun: boolean; lastOfRun: boolean };

/**
 * Where each message sits in its run. A run is one author's plain messages (words and stickers) on one day with no gap
 * of five minutes; a call or a system line always stands alone. The first of a run carries the tail and the name, the
 * last carries the avatar.
 */
export function placements(list: readonly ThreadMessage[]): Placement[] {
  const plain = (m?: ThreadMessage) => !!m && (m.kind === 'text' || m.kind === 'sticker');
  return list.map((m, i) => {
    const prev = list[i - 1];
    const next = list[i + 1];
    const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
    const joinsPrev = !newDay && !!prev && plain(prev) && plain(m) && prev.author.key === m.author.key && m.at - prev.at < RUN_GAP_MS;
    const joinsNext =
      !!next && plain(next) && plain(m) && next.author.key === m.author.key && next.at - m.at < RUN_GAP_MS && dayKey(next.at) === dayKey(m.at);
    return { newDay, firstOfRun: !joinsPrev, lastOfRun: !joinsNext };
  });
}

/** A reaction added or taken back, applied at once while the server confirms. */
export function toggled(list: readonly ThreadReaction[], emoji: string, add: boolean): ThreadReaction[] {
  const at = list.findIndex((r) => r.emoji === emoji);
  if (add) {
    if (at >= 0) return list[at]!.mine ? [...list] : list.map((r, i) => (i === at ? { ...r, count: r.count + 1, mine: true } : r));
    return [...list, { emoji, count: 1, mine: true }];
  }
  if (at < 0 || !list[at]!.mine) return [...list];
  const r = list[at]!;
  return r.count <= 1 ? list.filter((_, i) => i !== at) : list.map((x, i) => (i === at ? { ...x, count: x.count - 1, mine: false } : x));
}

/** The reactions one person may still add: three different emoji per message. */
export const MAX_REACTIONS = 3;
export const canAddReaction = (list: readonly ThreadReaction[]) => list.filter((r) => r.mine).length < MAX_REACTIONS;

/** A name colour per person, from the lavender family only (the theme has one accent). */
export function nameTone<T>(key: string, tones: readonly T[]): T {
  let h = 7;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tones[h % tones.length]!;
}
