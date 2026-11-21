/**
 * The text side of stickers and emoji, free of the art so it runs anywhere (tests included): the sticker id shape, how
 * many emoji a message is, and an emoji-aware backspace.
 */

/** The id shape the server accepts: `perps/01`. */
export const STICKER_ID = /^[a-z0-9]{2,20}\/\d{2}$/;

// One emoji: a pictograph (or a flag pair, or a keycap) with its variation selector, skin tone and ZWJ joins.
const ONE =
  '(?:\\p{Extended_Pictographic}|[\\u{1F1E6}-\\u{1F1FF}]{2}|[#*0-9]\\uFE0F?\\u20E3)(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*)*';
const ONE_RE = new RegExp(ONE, 'gu');
const ONLY_RE = new RegExp(`^(?:\\s*${ONE})+\\s*$`, 'u');
const LAST_RE = new RegExp(`(?:${ONE})$`, 'u');

/** 1 to 3 emoji and nothing else: shown big, without a bubble, the way Telegram does. Returns how many (0 = a normal message). */
export function jumboCount(body: string): number {
  const t = body.trim();
  if (!t || t.length > 48 || !ONLY_RE.test(t)) return 0;
  const n = t.match(ONE_RE)?.length ?? 0;
  return n <= 3 ? n : 0;
}

/** Deletes the last character, or the whole last emoji with its joins, like a keyboard's backspace. */
export function backspace(text: string): string {
  const m = text.match(LAST_RE);
  if (m) return text.slice(0, text.length - m[0].length);
  return Array.from(text).slice(0, -1).join('');
}

