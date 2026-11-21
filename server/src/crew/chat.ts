/**
 * What a club room and a direct conversation share (2026-11-21): stickers, reactions and how a message's reactions are
 * read back.
 *
 * A sticker travels as its id, `pack/slot` (`perps/01`). The art ships inside the app, so the server checks the shape and
 * stores the name; a pack the reader's app does not have yet shows as "Sticker" there. A reaction is a single emoji,
 * checked as one grapheme made of emoji code points, so a reaction cannot carry words.
 */
import { z } from 'zod';

/** `perps/01`: a pack id of 2-20 lowercase letters and digits, a slash, a two-digit slot. */
export const STICKER_RE = /^[a-z0-9]{2,20}\/\d{2}$/;
export const StickerId = z.string().trim().regex(STICKER_RE, 'a sticker is pack/slot, e.g. perps/01');

/** The most different emoji one person may put on one message (Telegram's own limit). */
export const MAX_REACTIONS_PER_PERSON = 3;

/** Code points an emoji is made of: pictographs, flag letters, keycaps, joiners, variation selectors, skin tones, tags. */
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9⃣‍️\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}])+$/u;
const HAS_PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** One emoji and nothing else. */
export function isOneEmoji(s: string): boolean {
  if (!s || Array.from(s).length > 16) return false;
  if (!EMOJI_ONLY.test(s) || !HAS_PICTURE.test(s)) return false;
  let n = 0;
  for (const _ of segmenter.segment(s)) if (++n > 1) return false;
  return n === 1;
}

export const Emoji = z.string().trim().refine(isOneEmoji, 'a reaction is one emoji');
export const ReactionInput = z.object({ emoji: Emoji }).strict();

export type Reaction = { emoji: string; count: number; mine: boolean };

/**
 * A subquery that reads one message's reactions as JSON: per emoji, how many and whether the reader is one of them,
 * the most used first. `table` is the reactions table, `message` the SQL naming the message id, `reader` the parameter
 * holding the reader's user id.
 */
export function reactionsOf(table: 'crew_reactions' | 'dm_reactions', message: string, reader: string): string {
  return `(SELECT coalesce(json_agg(json_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine)
                                    ORDER BY r.n DESC, r.first), '[]'::json)
             FROM (SELECT emoji, count(*)::int AS n, bool_or(user_id = ${reader}) AS mine, min(created_at) AS first
                     FROM ${table} WHERE message_id = ${message} GROUP BY emoji) r)`;
}
