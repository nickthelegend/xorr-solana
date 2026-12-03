/**
 * The web app's people, inbox, leaderboard, safety and position logic (2026-11-19), pure so it is unit-tested
 * (social.test.ts). Each rule is the phone's own, copied rather than re-invented:
 *
 *   names, handles, avatars   src/social/api.ts personName, src/profile/handle.ts, src/profile/avatars.ts
 *   identity marks            src/ui/Identity.tsx identityHash / walletField
 *   follow buttons            src/social/FollowButtons.tsx
 *   streak and record         src/profile/streak.ts, src/crew/traderRecord.ts
 *   inbox                     src/inbox/useInbox.ts, src/notifications/routes.ts interruptionFor
 *   podium                    src/crew/LeaderList.tsx
 *   permission                src/state/derived.ts killTitle / killExplanation / capUsed / termLeft / timeLeft
 *   position                  src/position/model.ts
 *
 * The server is the source of truth for every shape here (`server/src/routes/{profiles,social,crews}.ts`).
 */
import { callMove } from "./crew";
import type { ActivityEvent, CrewCall, CrewMessage, CrewRole, Fill } from "./types";

/* ───────────────────────── people ───────────────────────── */

export type FollowState = "none" | "pending" | "accepted";
export type Relationship = { following: FollowState; followsYou: FollowState; canMessage: boolean; isMe?: boolean };
export type Person = { wallet: string | null; displayName: string | null; handle: string | null };
export type Profile = Person & { bio: string | null; avatar?: string | null; updatedAt?: string | null };
export type ProfileEdit = { displayName?: string | null; handle?: string | null; bio?: string | null; avatar?: string | null };
export type DirectMessage = { id: string; body: string; at: string; fromMe: boolean; readAt: string | null };
export type Thread = { with: Person; last: { body: string; at: string; fromMe: boolean }; unread: number };
export type FollowRequest = Person & { at: string };

export type Leader = { rank: number; userId: string; wallet: string; walletShort: string; calls: number; copies: number; crews: number };
export type TraderCall = CrewMessage & { crew: { id: string; name: string; handle: string; privacy: "public" | "invite" } };
export type TraderCrew = {
  id: string;
  name: string;
  handle: string;
  privacy: "public" | "invite";
  role: CrewRole;
  memberCount: number;
  joinedAt: string;
  mine: boolean;
};
export type TraderProfile = {
  wallet: string;
  walletShort: string;
  isMe: boolean;
  since: string;
  stats: { calls: number; copies: number; copiers: number; crews: number };
  calls: TraderCall[];
  crews: TraderCrew[];
};

/** "5qqn…opwe": the four-and-four short form the server writes (`walletShort`). */
export function shortWallet(w: string | null | undefined): string {
  if (!w) return "";
  return w.length <= 9 ? w : `${w.slice(0, 4)}…${w.slice(-4)}`;
}

/** What to call someone: their name, else @handle, else the short wallet. */
export function personName(p: Person | null | undefined, wallet?: string | null): string {
  const w = p?.wallet ?? wallet ?? "";
  return p?.displayName?.trim() || (p?.handle ? `@${p.handle}` : null) || (w ? shortWallet(w) : "Someone");
}

/** The line under a name: "@handle · 5qqn…opwe", leaving out whatever the name already says. */
export function personSub(p: Person | null | undefined, wallet: string): string {
  const name = personName(p, wallet);
  const handle = p?.handle && name !== `@${p.handle}` ? `@${p.handle}` : null;
  const short = shortWallet(wallet);
  // A wallet with no name shows the 4…4 form as its name, so the line under it gives more of the address.
  const longer = wallet.length > 13 ? `${wallet.slice(0, 6)}…${wallet.slice(-6)}` : wallet;
  return [handle, name === short ? longer : short].filter(Boolean).join(" · ");
}

/* ───────────────────────── profile edits ───────────────────────── */

/** The mascot avatars the server accepts (`server/src/routes/profiles.ts` AVATAR_KEYS), art in public/art/avatars. */
export const AVATAR_KEYS = ["classic", "cap", "shades", "headphones", "crown", "beanie", "visor", "scarf"] as const;
export type AvatarKey = (typeof AVATAR_KEYS)[number];
export const AVATAR_LABELS: Record<AvatarKey, string> = {
  classic: "Classic",
  cap: "Cap",
  shades: "Shades",
  headphones: "Headphones",
  crown: "Crown",
  beanie: "Beanie",
  visor: "Visor",
  scarf: "Scarf",
};

export function isAvatarKey(k: unknown): k is AvatarKey {
  return typeof k === "string" && (AVATAR_KEYS as readonly string[]).includes(k);
}

export function avatarUrl(k: string | null | undefined): string | null {
  return isAvatarKey(k) ? `/art/avatars/${k}.png` : null;
}

export const LIMITS = { name: 40, bio: 160, handleMin: 3, handleMax: 20, dm: 1000 } as const;

/** A handle as people type it: lowercase, no leading @. Empty when there is none. */
export function cleanHandle(v: string): string {
  return v.trim().replace(/^@/, "").toLowerCase();
}

/** Why a handle would be refused, before asking the server; null when it is fine (or empty, which clears it). */
export function handleProblem(v: string): string | null {
  const h = cleanHandle(v);
  if (!h) return null;
  return /^[a-z0-9_]{3,20}$/.test(h) ? null : "A handle is 3 to 20 letters, digits or underscores";
}

export type ProfileDraft = { displayName: string; handle: string; bio: string; avatar: string | null };

/** Each field's problem, in the server's own words (profiles.ts ProfileInput). Empty when the draft can be saved. */
export function draftProblems(d: ProfileDraft): Partial<Record<keyof ProfileDraft, string>> {
  const out: Partial<Record<keyof ProfileDraft, string>> = {};
  if (d.displayName.trim().length > LIMITS.name) out.displayName = "A name is at most 40 characters";
  const h = handleProblem(d.handle);
  if (h) out.handle = h;
  if (d.bio.trim().length > LIMITS.bio) out.bio = "A bio is at most 160 characters";
  if (d.avatar != null && !isAvatarKey(d.avatar)) out.avatar = "Pick one of the eight avatars";
  return out;
}

export function draftFrom(p: Profile | null | undefined): ProfileDraft {
  return { displayName: p?.displayName ?? "", handle: p?.handle ?? "", bio: p?.bio ?? "", avatar: p?.avatar ?? null };
}

/**
 * Only what changed, in the shape `PUT /profile` takes: a field left out is kept, an empty one cleared. Null when
 * nothing changed, so Save can stay off.
 */
export function profileEdit(current: Profile | null | undefined, d: ProfileDraft): ProfileEdit | null {
  const was = draftFrom(current);
  const edit: ProfileEdit = {};
  const name = d.displayName.trim();
  if (name !== was.displayName.trim()) edit.displayName = name || null;
  const handle = cleanHandle(d.handle);
  if (handle !== cleanHandle(was.handle)) edit.handle = handle || null;
  const bio = d.bio.trim();
  if (bio !== was.bio.trim()) edit.bio = bio || null;
  if ((d.avatar ?? null) !== (was.avatar ?? null)) edit.avatar = d.avatar ?? null;
  return Object.keys(edit).length ? edit : null;
}

/* ───────────────────────── identity marks ───────────────────────── */

/** FNV-1a over the string's code units: stable across platforms, and spreads addresses that share a prefix. */
export function identityHash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** A wallet's mirrored 5×5 field (the phone's WalletMark): fifteen cells decide it, the other ten are their mirror. */
export function walletField(address: string): boolean[][] {
  const a = identityHash(address);
  const b = identityHash(`${address}:2`);
  const bit = (i: number) => (((i < 15 ? a : b) >>> (i % 15)) & 1) === 1;
  let cells = Array.from({ length: 15 }, (_, i) => bit(i));
  if (cells.filter(Boolean).length < 5) cells = cells.map((on, i) => on || ((b >>> i) & 1) === 1);
  return Array.from({ length: 5 }, (_, row) => {
    const left = [0, 1, 2].map((col) => cells[row * 3 + col]!);
    return [left[0]!, left[1]!, left[2]!, left[1]!, left[0]!];
  });
}

/* ───────────────────────── follow ───────────────────────── */

export type FollowAction = { label: string; primary: boolean; run: "follow" | "unfollow" | "accept" };

/**
 * Instagram's pill: Follow (white) becomes Requested until they accept, then Following; pressing Requested takes the
 * request back and Following unfollows. When they asked to follow you, Accept comes first; then Follow back.
 */
export function followAction(r: Relationship): FollowAction | null {
  if (r.isMe) return null;
  if (r.followsYou === "pending") return { label: "Accept", primary: true, run: "accept" };
  if (r.following === "accepted") return { label: "Following", primary: false, run: "unfollow" };
  if (r.following === "pending") return { label: "Requested", primary: false, run: "unfollow" };
  return { label: r.followsYou === "accepted" ? "Follow back" : "Follow", primary: true, run: "follow" };
}

/** What a hover over the pill should say it will do. */
export function followHint(a: FollowAction): string {
  return a.run === "accept" ? "Accept their request to follow you" : a.label === "Requested" ? "Take the request back" : a.run === "unfollow" ? "Unfollow" : "Ask to follow";
}

/* ───────────────────────── streak and record ───────────────────────── */

const dayOf = (t: number) => Math.floor(t / 86_400_000);

/** The run of consecutive UTC days, ending today or yesterday, with something recorded. Counted, never stored. */
export function dayStreak(dates: readonly (string | number | Date)[], now: number = Date.now()): number {
  const days = new Set<number>();
  for (const d of dates) {
    const t = typeof d === "number" ? d : new Date(d).getTime();
    if (Number.isFinite(t)) days.add(dayOf(t));
  }
  const today = dayOf(now);
  let cursor = days.has(today) ? today : days.has(today - 1) ? today - 1 : null;
  if (cursor === null) return 0;
  let n = 0;
  while (days.has(cursor)) {
    n += 1;
    cursor -= 1;
  }
  return n;
}

/** Of the calls that can be priced now, how many are in the caller's favour, and the middle move. Live, never stored. */
export function traderRecord(
  calls: readonly Pick<CrewMessage, "call">[],
  nowOf: (call: CrewCall) => number | null,
): { priced: number; up: number; median: number | null; winRate: number | null } {
  const moves = calls
    .map((m) => (m.call ? callMove(m.call, nowOf(m.call)) : null))
    .filter((v): v is number => v != null && Number.isFinite(v))
    .sort((a, b) => a - b);
  const mid = moves.length >> 1;
  const up = moves.filter((v) => v > 0).length;
  return {
    priced: moves.length,
    up,
    median: moves.length ? (moves.length % 2 ? moves[mid]! : (moves[mid - 1]! + moves[mid]!) / 2) : null,
    winRate: moves.length ? (up / moves.length) * 100 : null,
  };
}

/** The live price key a call is measured against: the perp's mark, the xStock's price, the meme's pool price. */
export const priceKey = (call: Pick<CrewCall, "kind" | "market">) => `${call.kind}:${call.market}`;

/** "1 call", "3 copies". */
export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? word : many}`;
}

/* ───────────────────────── messages ───────────────────────── */

/** A sent message shows at once, until the next read carries it; oldest first, no duplicates. */
export function mergeThread(server: readonly DirectMessage[], sent: readonly DirectMessage[]): DirectMessage[] {
  const known = new Set(server.map((m) => m.id));
  return [...server, ...sent.filter((m) => !known.has(m.id))].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || Number(a.id) - Number(b.id));
}

export type MessageLine = { m: DirectMessage; day: string | null; endOfRun: boolean; startOfRun: boolean };

/** "Today", "Yesterday", "Mon 16 Nov": the separator over the first message of each day. */
export function dayLabel(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  const d = dayOf(t - new Date(t).getTimezoneOffset() * 60_000);
  const today = dayOf(now - new Date(now).getTimezoneOffset() * 60_000);
  if (d === today) return "Today";
  if (d === today - 1) return "Yesterday";
  return new Date(t).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

/**
 * The conversation as Messenger draws it: a day separator over each day's first message, and runs of one side so the
 * time sits under the last message of a run. A gap of over five minutes starts a new run.
 */
export function messageLines(messages: readonly DirectMessage[], now: number = Date.now()): MessageLine[] {
  return messages.map((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const day = dayLabel(m.at, now);
    const newDay = !prev || dayLabel(prev.at, now) !== day;
    const gap = (a: DirectMessage, b: DirectMessage) => Math.abs(Date.parse(b.at) - Date.parse(a.at)) > 5 * 60_000;
    return {
      m,
      day: newDay ? day : null,
      startOfRun: newDay || !prev || prev.fromMe !== m.fromMe || gap(prev, m),
      endOfRun: !next || next.fromMe !== m.fromMe || gap(m, next) || dayLabel(next.at, now) !== day,
    };
  });
}

/** "now", "4m", "3h", then the weekday, then the date: the time a thread list shows. */
export function chatTime(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, (now - t) / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  if (m < 7 * 1440) return new Date(t).toLocaleDateString("en-US", { weekday: "short" });
  return new Date(t).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

/** "4:05 PM": the clock time under a run. */
export function clockTime(iso: string): string {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
}

/** Threads whose person matches the search words, by name, handle or wallet. */
export function filterThreads(threads: readonly Thread[], q: string): Thread[] {
  const words = q.trim().toLowerCase().replace(/^@/, "");
  if (!words) return [...threads];
  return threads.filter((t) => `${t.with.displayName ?? ""} ${t.with.handle ?? ""} ${t.with.wallet ?? ""}`.toLowerCase().includes(words));
}

/* ───────────────────────── notifications ───────────────────────── */

export type FeedCall = CrewMessage & { crew: { id: string; name: string; handle: string } };
export type AlertRow = {
  id: string;
  name: string;
  lastFiredAt?: string | null;
  fireCount?: number;
  armed?: boolean;
  symbol?: string | null;
  kind?: string;
  detail?: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
};
export type NoticeTab = "all" | "calls" | "alerts" | "agent";
export type NoticeKind =
  | "proposal-awaiting"
  | "strategy-blocked"
  | "panic-flatten"
  | "dca-executed"
  | "allowlist-changed"
  | "alert-fired";

/** Which of the agent's own rows would have pushed a notification (the phone's `interruptionFor`), else null. */
export function interruptionFor(row: Pick<ActivityEvent, "action" | "detail" | "kind" | "agent">): NoticeKind | null {
  const { action, detail, kind, agent } = row;
  if (kind === "risk" && action.startsWith("Asked before buying ")) return "proposal-awaiting";
  if (kind === "block" && action.startsWith("Skipped ")) return "strategy-blocked";
  if (detail.includes("You asked to be flattened")) return "panic-flatten";
  if ((kind === "trade" && /^(Bought|Sold) \d+\.\d{4} /.test(action)) || (kind === "yield" && action.startsWith("Supplied "))) return "dca-executed";
  if (action === "Withdrawal address added" || action === "Withdrawal address removed") return "allowlist-changed";
  if (kind === "risk" && agent === "Drawdown Guard" && !/^(Nothing to do for |Would have |Nothing to sell)/.test(action)) return "alert-fired";
  return null;
}

export type Notice =
  | { type: "call"; key: string; at: number; call: FeedCall }
  | { type: "alert"; key: string; at: number; alert: AlertRow }
  | { type: "agent"; key: string; at: number; event: ActivityEvent; kind: NoticeKind };

/** Everything that wanted attention, newest first: crew calls, alerts that went off, and the agent's interruptions. */
export function notices(
  src: { calls?: readonly FeedCall[]; alerts?: readonly AlertRow[]; activity?: readonly ActivityEvent[] },
  tab: NoticeTab,
): Notice[] {
  const out: Notice[] = [];
  if (tab === "all" || tab === "calls")
    for (const c of src.calls ?? []) if (c.call) out.push({ type: "call", key: `c${c.id}`, at: Date.parse(c.createdAt), call: c });
  if (tab === "all" || tab === "alerts")
    for (const a of src.alerts ?? []) if (a.lastFiredAt) out.push({ type: "alert", key: `l${a.id}`, at: Date.parse(a.lastFiredAt), alert: a });
  if (tab === "all" || tab === "agent")
    for (const e of src.activity ?? []) {
      const kind = interruptionFor(e);
      if (kind) out.push({ type: "agent", key: `a${e.id}`, at: typeof e.at === "number" ? e.at : 0, event: e, kind });
    }
  return out.sort((a, b) => b.at - a.at);
}

/** Where an agent notice opens on the web. */
export function noticeHref(kind: NoticeKind): string {
  return kind === "allowlist-changed" ? "/settings" : kind === "alert-fired" ? "/inbox?tab=notifications" : "/agents";
}

/* ───────────────────────── leaderboard ───────────────────────── */

/** The podium as it stands, second, first, third; a place nobody holds is undefined (an open spot, never a made-up caller). */
export function podium<L extends { rank: number }>(leaders: readonly L[]): [L | undefined, L | undefined, L | undefined] {
  const at = (r: number) => leaders.find((l) => l.rank === r);
  return [at(2), at(1), at(3)];
}

export type LeaderSort = "copies" | "calls" | "crews";

/** The list below the podium: search by wallet, then the server's rank or a re-sort on one column (ties by rank). */
export function leaderRows<L extends Leader>(leaders: readonly L[], q: string, sort: LeaderSort, names?: Map<string, Person>): L[] {
  const words = q.trim().toLowerCase().replace(/^@/, "");
  const hit = (l: L) => {
    if (!words) return true;
    const p = names?.get(l.wallet);
    return `${l.wallet} ${p?.displayName ?? ""} ${p?.handle ?? ""}`.toLowerCase().includes(words);
  };
  const rows = leaders.filter(hit);
  if (sort === "copies") return rows.sort((a, b) => a.rank - b.rank);
  return rows.sort((a, b) => b[sort] - a[sort] || a.rank - b.rank);
}

/* ───────────────────────── permission (Safety) ───────────────────────── */

/** `GET /delegation` on Solana (server/src/routes/index.ts): the SPL approval with the cap and end the owner chose. */
export type Delegation = {
  delegatePubkey: string;
  delegateName?: string | null;
  delegateIsCurrent?: boolean;
  ownerPubkey: string;
  ownerName?: string | null;
  dailyCapUsd: number;
  expiresAt: number;
  grantedAt?: number | null;
  venueAllowlist?: string[];
  withdrawalAllowlist?: string[];
  revoked: boolean;
  remainingTodayUsd?: number;
  spentTodayUsd?: number;
  allowanceUsd?: number;
};

export type PermissionState = "asking" | "unknown" | "none" | "live" | "stopped" | "expired" | "disconnected";

/** One answer, in the phone's order: unknown outranks everything, then disconnected, none, expired, stopped, live. */
export function permissionState(d: Delegation | null | undefined, opts: { error?: unknown; loading?: boolean; now?: number } = {}): PermissionState {
  if (d === undefined) return opts.error ? "unknown" : "asking";
  if (d === null) return "none";
  if (!d.revoked && d.delegateIsCurrent === false) return "disconnected";
  if (!d.revoked && Number.isFinite(d.expiresAt) && d.expiresAt > 0 && d.expiresAt <= (opts.now ?? Date.now())) return "expired";
  return d.revoked ? "stopped" : "live";
}

export const PERMISSION_LABEL: Record<PermissionState, string> = {
  asking: "Reading",
  unknown: "Unknown",
  none: "Not granted",
  live: "Live",
  stopped: "Stopped",
  expired: "Expired",
  disconnected: "Disconnected",
};

export function permissionTitle(s: PermissionState): string {
  switch (s) {
    case "asking":
      return "Reading your permission";
    case "unknown":
      return "Couldn’t read your permission";
    case "none":
      return "Nothing can trade yet";
    case "disconnected":
      return "Nothing can trade";
    case "expired":
      return "Your permission has ended";
    case "stopped":
      return "Trading is stopped";
    case "live":
      return "Trading is live";
  }
}

export function permissionLine(s: PermissionState, running?: { agents: number; strategies: number }): string {
  if (s === "asking") return "Asking the chain what your agent may do.";
  if (s === "unknown") return "Anything you granted stays in force.";
  if (s === "disconnected") return "Reconnect to trade again. Your funds are untouched.";
  if (s === "none") return "Your agent can’t trade until you sign its limits.";
  if (s === "expired") return "It reached its end date. Grant again to continue.";
  if (s === "stopped") return "Nothing trades until you resume.";
  if (!running) return "Couldn’t count what is running.";
  const { agents, strategies } = running;
  if (agents + strategies === 0) return "Nothing is running. Anything you start can trade.";
  const named = [agents > 0 ? plural(agents, "agent") : null, strategies > 0 ? plural(strategies, "strategy", "strategies") : null].filter(Boolean);
  return `${named.join(" and ")} can trade within your limits.`;
}

/** Today's cap used, 0 to 1, or undefined when the server gave no spend. */
export function capUsed(d: Pick<Delegation, "dailyCapUsd" | "spentTodayUsd"> | null | undefined): number | undefined {
  const cap = d?.dailyCapUsd;
  const spent = d?.spentTodayUsd;
  if (typeof cap !== "number" || typeof spent !== "number" || !Number.isFinite(cap) || !Number.isFinite(spent) || cap <= 0 || spent < 0) return undefined;
  return spent / cap;
}

/** How much of the term is left, 0 to 1, or undefined without a recorded start. */
export function termLeft(d: Pick<Delegation, "expiresAt" | "grantedAt"> | null | undefined, now: number): number | undefined {
  const end = d?.expiresAt;
  const start = d?.grantedAt;
  if (typeof end !== "number" || typeof start !== "number" || !Number.isFinite(end) || !Number.isFinite(start) || end <= start) return undefined;
  return Math.min(1, Math.max(0, (end - now) / (end - start)));
}

/** "5d" / "5 days" to the end, or a dash. */
export function timeLeft(expiresAt: number | undefined, now: number): { figure: string; words: string } {
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= 0) return { figure: "—", words: "unknown" };
  const ms = Math.max(0, expiresAt - now);
  for (const [unit, short, long] of [
    [86_400_000, "d", "day"],
    [3_600_000, "h", "hour"],
    [60_000, "m", "minute"],
  ] as const) {
    const n = Math.floor(ms / unit);
    if (n >= 1) return { figure: `${n}${short}`, words: `${n} ${long}${n === 1 ? "" : "s"}` };
  }
  return { figure: "0m", words: "under a minute" };
}

/* ───────────────────────── position ───────────────────────── */

export type RawVenuePosition = {
  market: string;
  side: string;
  traderPdaIndex?: number;
  subaccountIndex?: number;
  position?: string;
  publicKey?: string;
  positionPubkey?: string;
  baseUnits?: number | null;
  sizeUsd?: number | null;
  notionalUsd?: number | null;
  entryPrice?: number | null;
  markPrice?: number | null;
  liquidationPrice?: number | null;
  unrealizedPnlUsd?: number | null;
  collateralUsd?: number | null;
  marginUsd?: number | null;
  leverage?: number | null;
  totalFeesUsd?: number | null;
  openedAt?: number | null;
  isolated?: boolean;
};

export type PositionView = {
  source: "venue" | "fill";
  venue: string;
  market: string;
  base: string;
  side: "long" | "short" | null;
  status: "open" | "closed" | "filled";
  entry: number | null;
  exit: number | null;
  mark: number | null;
  liq: number | null;
  units: number | null;
  sizeUsd: number | null;
  marginUsd: number | null;
  leverage: number | null;
  cross: boolean;
  pnlUsd: number | null;
  feesUsd: number | null;
  openedAt: number | null;
  closedAt: number | null;
  traderPdaIndex?: number;
  subaccountIndex?: number;
  position?: string;
  signature?: string;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v: unknown): number | null => {
  const n = num(v);
  return n != null && n > 0 ? n : null;
};

export const baseOf = (market: string) => market.replace(/[-/].*$/, "").toUpperCase();

export function sideOf(side: string): "long" | "short" | null {
  const s = side.toLowerCase();
  return s === "long" || s === "bid" || s === "buy" ? "long" : s === "short" || s === "ask" ? "short" : null;
}

/** A venue's open position in the page's shape: every figure the venue's, or arithmetic on two it gave. */
export function fromVenue(venue: string, r: RawVenuePosition): PositionView {
  const side = sideOf(r.side);
  const dir = side === "short" ? -1 : 1;
  const entry = positive(r.entryPrice);
  const pnl = num(r.unrealizedPnlUsd);
  let units = positive(r.baseUnits);
  const sizeGiven = positive(r.sizeUsd) ?? positive(r.notionalUsd);
  if (units == null && sizeGiven != null && entry != null) units = sizeGiven / entry;
  const mark = positive(r.markPrice) ?? (entry != null && units != null && pnl != null ? entry + pnl / (units * dir) : null);
  const sizeUsd = sizeGiven ?? (units != null && (mark ?? entry) != null ? units * (mark ?? entry)! : null);
  const marginUsd = positive(r.collateralUsd) ?? positive(r.marginUsd);
  const cross = r.isolated === false && marginUsd == null;
  const leverage = positive(r.leverage) ?? (marginUsd != null && sizeUsd != null ? sizeUsd / marginUsd : null);
  return {
    position: r.positionPubkey ?? r.position ?? r.publicKey,
    traderPdaIndex: r.traderPdaIndex, subaccountIndex: r.subaccountIndex,
    source: "venue",
    venue,
    market: r.market,
    base: baseOf(r.market),
    side,
    status: "open",
    entry,
    exit: null,
    mark,
    liq: positive(r.liquidationPrice),
    units,
    sizeUsd,
    marginUsd,
    leverage,
    cross,
    pnlUsd: pnl,
    feesUsd: num(r.totalFeesUsd),
    openedAt: positive(r.openedAt),
    closedAt: null,
  };
}

/** One booked fill: a perp open is the position as it opened, a close its exit, a spot trade has no side. */
export function fromFill(f: Fill): PositionView {
  const at = Date.parse(f.landedAt);
  const perp = f.kind === "perps";
  const side = perp ? sideOf(f.side) : null;
  const closing = f.side === "close";
  const usd = f.notionalUnit === "USD" ? num(f.notional) : null;
  const margin = perp && f.amountUnit !== "%" ? positive(Number(f.amount)) : null;
  return {
    source: "fill",
    venue: f.venue,
    market: f.market,
    base: baseOf(f.market),
    side,
    status: closing ? "closed" : "filled",
    entry: closing ? null : positive(f.priceUnit === "USD" ? f.price : null),
    exit: closing ? positive(f.priceUnit === "USD" ? f.price : null) : null,
    mark: null,
    liq: null,
    units: positive(f.units),
    sizeUsd: usd ?? (margin != null && f.leverage ? margin * f.leverage : null),
    marginUsd: margin,
    leverage: positive(f.leverage),
    cross: false,
    pnlUsd: null,
    feesUsd: null,
    openedAt: closing || !Number.isFinite(at) ? null : at,
    closedAt: closing && Number.isFinite(at) ? at : null,
    signature: f.signature,
  };
}

/** Profit over margin where the position has one, else over the size it opened at. */
export function roiOf(v: Pick<PositionView, "pnlUsd" | "marginUsd" | "sizeUsd">): { pct: number; basis: "margin" | "size" } | null {
  if (v.pnlUsd == null) return null;
  if (v.marginUsd) return { pct: (v.pnlUsd / v.marginUsd) * 100, basis: "margin" };
  const opened = v.sizeUsd != null ? v.sizeUsd - v.pnlUsd : null;
  return opened && opened > 0 ? { pct: (v.pnlUsd / opened) * 100, basis: "size" } : null;
}

/** "3 min", "5h 04m", "183d 2h". */
export function heldFor(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** Distance from the mark to liquidation as a share of the mark; null without both. */
export function liqDistance(v: Pick<PositionView, "mark" | "liq" | "side">): number | null {
  if (v.mark == null || v.liq == null || !v.side) return null;
  const d = v.side === "long" ? (v.mark - v.liq) / v.mark : (v.liq - v.mark) / v.mark;
  return Number.isFinite(d) ? d * 100 : null;
}

const WINDOWS = [1, 7, 30, 90, 180, 365] as const;
/** The candle feed's day window: the smallest that covers the hold with a margin either side. */
export function chartDays(openedAt: number | null, closedAt: number | null, now: number): number {
  if (openedAt == null) return 7;
  const span = Math.max((closedAt ?? now) - openedAt, 3_600_000);
  const need = (now - openedAt + span * 0.15) / 86_400_000;
  return WINDOWS.find((d) => d >= need) ?? 365;
}

export type OhlcRow = [t: number, o: number, h: number, l: number, c: number];

/** The candles around the hold: a little before it opened to a little after it closed (or now). */
export function holdWindow(rows: readonly OhlcRow[], openedAt: number | null, closedAt: number | null, now: number): OhlcRow[] {
  const clean = rows.filter((r) => r.length >= 5 && r.slice(0, 5).every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
  if (openedAt == null || clean.length < 3) return clean;
  const end = closedAt ?? now;
  const pad = Math.max((end - openedAt) * 0.12, 3 * ((clean[1]![0] - clean[0]![0]) || 3_600_000));
  const kept = clean.filter((r) => r[0] >= openedAt - pad && r[0] <= end + pad);
  return kept.length >= 3 ? kept : clean;
}

/** The web route for a venue position (`/position/<venue>/<market>?owner=&side=`) or a booked fill (`/position/fill/<sig>`). */
export function positionHref(p: { venue: string; market: string; owner?: string | null; side?: string | null } | { signature: string }): string {
  if ("signature" in p) return `/position/fill/${encodeURIComponent(p.signature)}`;
  const q = new URLSearchParams();
  if (p.owner) q.set("owner", p.owner);
  if (p.side) q.set("side", p.side.toLowerCase());
  const s = q.toString();
  return `/position/${encodeURIComponent(p.venue)}/${encodeURIComponent(p.market)}${s ? `?${s}` : ""}`;
}

/** Read a `/position/...` path back: a venue position, a fill, or null for anything else. */
export function parsePositionPath(parts: readonly string[]): { kind: "venue"; venue: string; market: string } | { kind: "fill"; signature: string } | null {
  const [a, b, ...rest] = parts.map((p) => decodeURIComponent(p));
  if (!a || !b || rest.length) return null;
  if (a === "fill") return { kind: "fill", signature: b };
  return { kind: "venue", venue: a, market: b };
}

/** Strategy Market listings by this wallet: the server writes an author's wallet short, so match either form. */
export function byAuthor<S extends { author: { wallet: string; isYou?: boolean } }>(rows: readonly S[], wallet: string, isMe: boolean): S[] {
  const short = shortWallet(wallet);
  return rows.filter((s) => (isMe && s.author.isYou) || s.author.wallet === wallet || s.author.wallet === short);
}

/* ───────────────────────── price alerts ───────────────────────── */

export type PriceAlertDraft = { symbol: string; direction: "above" | "below"; level: string };

/** Why a price alert would be refused before asking the server, or null. */
export function priceAlertProblem(d: PriceAlertDraft): string | null {
  const sym = d.symbol.trim();
  if (!sym) return "Pick a market";
  if (!/^[A-Za-z0-9.\-/]{1,20}$/.test(sym)) return "Use a ticker like SOL or TSLAx";
  const n = Number(d.level);
  if (!d.level.trim() || !Number.isFinite(n) || n <= 0) return "Enter a price above zero";
  return null;
}

/** A ticker as the price feeds name it: upper case, except an xStock's trailing lowercase x ("TSLAx"). */
export function alertSymbol(raw: string): string {
  const s = raw.trim();
  return s.length > 2 && s.endsWith("x") ? `${s.slice(0, -1).toUpperCase()}x` : s.toUpperCase();
}

/** The body `POST /alerts` takes for a price alert, named the way the list reads it: "SOL above $80". */
export function priceAlertBody(d: PriceAlertDraft): { kind: "price"; symbol: string; name: string; detail: string; config: Record<string, number> } {
  const symbol = alertSymbol(d.symbol);
  const level = Number(d.level);
  const shown = level.toLocaleString("en-US", { maximumFractionDigits: level >= 1 ? 2 : 8 });
  return {
    kind: "price",
    symbol,
    name: `${symbol} ${d.direction} $${shown}`,
    detail: `Tells you when ${symbol} goes ${d.direction} $${shown}.`,
    config: { [d.direction]: level },
  };
}
