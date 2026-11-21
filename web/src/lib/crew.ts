/**
 * Crew room and chat helpers. `callMove` is copied from the Expo app's `src/crew/callMove.ts`, `callTitle` and
 * `handleFrom` from `src/crew/api.ts` (2026-11-14); the chat list and thread helpers below (2026-11-21) follow Clashy's
 * `src/ui/chat-thread.tsx` and `src/stickers/index.ts`. Pure (crew.test.ts).
 */
import type { CrewCall, CrewMessage, Fill } from "./types";

const BUYS = ["long", "buy", "yes"];

/** Long, buy and yes are the buying sides; short, sell and no the selling ones. */
export const isBuySide = (side: string) => BUYS.includes(side);

/** The move since a call's entry in the caller's favour: a short that falls is a gain; a perp's at its leverage. */
export function callMove(call: CrewCall, now: number | null | undefined): number | null {
  if (call.entryPrice == null || now == null || !call.entryPrice) return null;
  const raw = ((now - call.entryPrice) / call.entryPrice) * 100;
  return (BUYS.includes(call.side) ? raw : -raw) * (call.kind === "perps" ? call.leverage ?? 1 : 1);
}

/** A side as the app says it: Nick wants Buy and Sell everywhere, so a perp's long and short read BUY and SELL too. */
export function sideWord(side: string) {
  return side === "long" ? "BUY" : side === "short" ? "SELL" : side.toUpperCase();
}

/** "BUY SOL 3x" — a call in the fewest words. */
export function callTitle(call: CrewCall) {
  const market = call.kind === "memes" ? `${call.market.slice(0, 4)}…` : call.market;
  return `${sideWord(call.side)} ${market}${call.leverage ? ` ${call.leverage}×` : ""}`;
}

/** The crew's handle as a lowercase slug of its name. */
export function handleFrom(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
}

/** Merge newer messages into a room's list by id, oldest first, without duplicates. */
export function mergeMessages<M extends { id: number }>(have: readonly M[], incoming: readonly M[]): M[] {
  const byId = new Map<number, M>();
  for (const m of have) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/* ───────── times ───────── */

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** A chat row's time, as Telegram writes it: "2:05 PM" today, "Mon" this week, "Nov 12" this year, else "Nov 12, 2025". */
export function chatTime(at: number, now: number): string {
  const d = new Date(at);
  const t = new Date(now);
  if (sameDay(d, t)) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (now - at < 6 * 86_400_000 && at < now) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === t.getFullYear() ? undefined : "numeric" });
}

/** A bubble's own time: "2:05 PM". */
export const clock = (at: number) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** The pill over the first message of each day: "Today", "Yesterday", "Thursday, November 12", with the year when it is not this one. */
export function dayLabel(at: number, now: number): string {
  const d = new Date(at);
  const t = new Date(now);
  const y = new Date(now);
  y.setDate(t.getDate() - 1);
  if (sameDay(d, t)) return "Today";
  if (sameDay(d, y)) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: d.getFullYear() === t.getFullYear() ? undefined : "numeric" });
}

/* ───────── the thread ───────── */

/** What the thread needs to group a message: who wrote it, when, and whether it is an ordinary one. */
export type Groupable = { author: string; at: number; plain: boolean };
export type Placement = { newDay: boolean; firstOfRun: boolean; lastOfRun: boolean };

/** Five minutes: Telegram starts a new run (a new tail, a new name) after a gap this long. */
export const RUN_GAP_MS = 5 * 60_000;

/**
 * Where each message sits: a day pill over the first of each day, and runs of messages from one person within five
 * minutes, so only the first of a run carries the name and the tail, and only the last the avatar.
 */
export function placements(rows: readonly Groupable[]): Placement[] {
  return rows.map((r, i) => {
    const prev = rows[i - 1];
    const next = rows[i + 1];
    const newDay = !prev || new Date(prev.at).toDateString() !== new Date(r.at).toDateString();
    const nextNewDay = !next || new Date(next.at).toDateString() !== new Date(r.at).toDateString();
    const firstOfRun = newDay || !prev || !prev.plain || !r.plain || prev.author !== r.author || r.at - prev.at >= RUN_GAP_MS;
    const lastOfRun = nextNewDay || !next || !next.plain || !r.plain || next.author !== r.author || next.at - r.at >= RUN_GAP_MS;
    return { newDay, firstOfRun, lastOfRun };
  });
}

// One emoji: a pictograph (or a flag pair, or a keycap) with its variation selector, skin tone and joins.
const ONE = "(?:\\p{Extended_Pictographic}|[\\u{1F1E6}-\\u{1F1FF}]{2}|[#*0-9]\\uFE0F?\\u20E3)(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*)*";
const ONE_RE = new RegExp(ONE, "gu");
const ONLY_RE = new RegExp(`^(?:\\s*${ONE})+\\s*$`, "u");

/** 1 to 3 emoji and nothing else, which Telegram draws big without a bubble: how many (0 for an ordinary message). */
export function jumboCount(text: string | null | undefined): number {
  const t = (text ?? "").trim();
  if (!t || t.length > 48 || !ONLY_RE.test(t)) return 0;
  const n = t.match(ONE_RE)?.length ?? 0;
  return n <= 3 ? n : 0;
}

/* ───────── the chat list ───────── */

export type Folder = "all" | "clubs" | "dms" | "agents";

/** A row of the chat list, whatever it opens. `at` is the last activity, for ordering. */
export type ChatKey = `club:${string}` | `dm:${string}` | `agent:${string}`;

/** Pinned chats first, in the order they were pinned; then the rest by their last activity, newest first. */
export function orderChats<T extends { key: ChatKey; at: number }>(rows: readonly T[], pinned: readonly ChatKey[]): T[] {
  const rank = new Map(pinned.map((k, i) => [k, i]));
  return [...rows].sort((a, b) => {
    const pa = rank.get(a.key);
    const pb = rank.get(b.key);
    if (pa != null || pb != null) return (pa ?? Infinity) - (pb ?? Infinity);
    return b.at - a.at;
  });
}

/** Whether a row's name or handle holds what was typed, ignoring case and a leading @. */
export function chatMatches(q: string, ...fields: (string | null | undefined)[]) {
  const s = q.trim().replace(/^@/, "").toLowerCase();
  if (!s) return true;
  return fields.some((f) => !!f && f.toLowerCase().includes(s));
}

/**
 * Whether a club has news since you last had it open: its last message is newer than the one you last saw and was
 * not yours. A club you have never opened on this device counts as read up to now (`readAt` null), never as unread.
 */
export function clubUnread(last: { createdAt: string; author: string; kind: string } | null, readAt: string | null, me: string | null): boolean {
  if (!last || readAt == null) return false;
  if (last.kind === "system") return false;
  if (me && last.author === me) return false;
  return Date.parse(last.createdAt) > Date.parse(readAt);
}

/* ───────── calls and copies ───────── */

/**
 * The fill that copies a call: the same kind and market, the call's direction (a perp's long or short, a buy or sell
 * for the rest; a prediction is copied by buying it), landed after the copy was started. Newest first wins.
 */
export function copyFill(fills: readonly Fill[], call: CrewCall, since: number): Fill | null {
  const want = isBuySide(call.side);
  const hits = fills.filter((f) => {
    if (f.kind !== call.kind || f.market !== call.market) return false;
    if (Date.parse(f.landedAt) < since) return false;
    if (call.kind === "predict") return f.side === "buy" || f.side === call.side;
    return isBuySide(f.side) === want;
  });
  return hits.sort((a, b) => Date.parse(b.landedAt) - Date.parse(a.landedAt))[0] ?? null;
}

/** A copy's size in dollars when the fill was counted in dollars; null otherwise (a meme bought in SOL), never a guess. */
export const copySizeUsd = (f: Fill): number | null => (f.notionalUnit === "USD" && f.notional != null && f.notional > 0 ? f.notional : null);

export type CallStats = { calls: number; copies: number; priced: number; up: number; best: number | null };

/** A club's record from its calls: how many, how often copied, and how many are in profit at today's price. */
export function callStats(calls: readonly Pick<CrewMessage, "call" | "copyCount">[], priceOf: (kind: string, market: string) => number | null): CallStats {
  let copies = 0;
  let priced = 0;
  let up = 0;
  let best: number | null = null;
  for (const m of calls) {
    if (!m.call) continue;
    copies += m.copyCount;
    const move = m.call.kind === "predict" ? null : callMove(m.call, priceOf(m.call.kind, m.call.market));
    if (move == null) continue;
    priced += 1;
    if (move > 0) up += 1;
    best = best == null ? move : Math.max(best, move);
  }
  return { calls: calls.filter((m) => m.call).length, copies, priced, up, best };
}

/** "12 copies", "You and 3 others", "You copied". */
export function copyLine(count: number, mine: boolean): string {
  if (mine) return count <= 1 ? "You copied" : `You and ${count - 1} other${count === 2 ? "" : "s"}`;
  return count === 0 ? "No copies yet" : `${count} ${count === 1 ? "copy" : "copies"}`;
}
