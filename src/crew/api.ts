/** XORR Crew — the client for /crews. Every route needs a session; every trade stays in the member's own wallet. */
import { api } from '@/data/api';

export type CrewRole = 'owner' | 'caller' | 'member';
export type CrewPrivacy = 'public' | 'invite';
export type CrewSummary = {
  id: string;
  handle: string;
  name: string;
  about: string;
  privacy: CrewPrivacy;
  createdAt: string;
  memberCount: number;
  /** Members with the room open in the last minute (2026-11-21). */
  onlineCount?: number;
  callCount: number;
  myRole: CrewRole | null;
  lastMessage: {
    text: string | null;
    kind: CrewMessageKind;
    createdAt: string;
    author: string;
  } | null;
};
export type CrewMember = {
  userId: string;
  wallet: string;
  walletShort: string;
  role: CrewRole;
  joinedAt: string;
};
export type CrewDetail = {
  crew: CrewSummary;
  members: CrewMember[];
  myRole: CrewRole | null;
  inviteCode: string | null;
};
export type CallKind = 'perps' | 'stocks' | 'memes' | 'predict';
export type CallSide = 'long' | 'short' | 'buy' | 'sell' | 'yes' | 'no';
export type CrewCall = {
  kind: CallKind;
  market: string;
  venue: string;
  side: CallSide;
  leverage?: number;
  sizeUsd?: number;
  entryPrice: number | null;
  tp?: number;
  sl?: number;
  note?: string;
};
export type CrewMessageKind = 'text' | 'call' | 'system' | 'sticker';
/** One emoji on a message: how many put it there, and whether you are one of them (2026-11-21). */
export type CrewReaction = { emoji: string; count: number; mine: boolean };
/** The agent that posted a message, when an agent did. `art` names the persona whose mascot the app draws. */
export type CrewAgent = { id: string; name: string; art: string | null };
export type CrewMessage = {
  id: number;
  kind: CrewMessageKind;
  text: string | null;
  call: CrewCall | null;
  author: { userId: string; wallet: string; walletShort: string; role: CrewRole | null };
  agent?: CrewAgent | null;
  reactions?: CrewReaction[];
  createdAt: string;
  copyCount: number;
  copiedByMe: boolean;
  /** The first three wallets that copied a call, oldest first (2026-11-21). */
  copiers?: string[];
  /** The message this one answers, as a short preview. */
  replyTo?: {
    id: number;
    walletShort: string;
    kind: CrewMessageKind | null;
    text: string;
    call: CrewCall | null;
  } | null;
};
export type FeedCall = CrewMessage & { crew: { id: string; name: string; handle: string } };
export type Leader = {
  rank: number;
  userId: string;
  wallet: string;
  walletShort: string;
  calls: number;
  copies: number;
  crews: number;
};

/** A trader's public record (`GET /traders/:wallet`): what the reader could see in a room, nothing more. */
export type TraderCall = CrewMessage & {
  crew: { id: string; name: string; handle: string; privacy: CrewPrivacy };
};
export type TraderCrew = {
  id: string;
  name: string;
  handle: string;
  privacy: CrewPrivacy;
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

const id = (v: string) => encodeURIComponent(v);

export const crewApi = {
  list: (scope: 'mine' | 'discover', q = '') =>
    api.get<{ scope: string; crews: CrewSummary[] }>(
      `/crews?scope=${scope}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`,
    ),
  create: (body: { handle: string; name: string; about?: string; privacy: CrewPrivacy }) =>
    api.post<CrewDetail>('/crews', body),
  get: (crew: string) => api.get<CrewDetail>(`/crews/${id(crew)}`),
  join: (crew: string, code?: string) =>
    api.post<CrewDetail>(`/crews/${id(crew)}/join`, code ? { code } : {}),
  /** Join an invite-only crew from its code alone; the code names the crew. */
  redeem: (code: string) => api.post<CrewDetail>('/crews/redeem', { code }),
  leave: (crew: string) =>
    api.post<{ left: true; crewDeleted: boolean }>(`/crews/${id(crew)}/leave`, {}),
  setRole: (crew: string, userId: string, role: 'caller' | 'member') =>
    api.post<CrewDetail>(`/crews/${id(crew)}/role`, { userId, role }),
  rotateInvite: (crew: string) =>
    api.post<{ inviteCode: string }>(`/crews/${id(crew)}/invite/rotate`, {}),
  /**
   * With `wait`, the server holds the read until something newer is posted, a reaction changes, or that many seconds
   * pass. `rx` is the reactions cursor the last read returned: the answer carries the messages whose reactions moved.
   */
  messages: (crew: string, after?: number, wait?: number, rx?: number) =>
    api.get<{
      messages: CrewMessage[];
      myRole: CrewRole | null;
      pinned?: CrewMessage | null;
      reactions?: { messageId: number; reactions: CrewReaction[] }[];
      rx?: number;
    }>(
      `/crews/${id(crew)}/messages?limit=50${after ? `&after=${after}` : ''}${after && wait ? `&wait=${wait}` : ''}${rx != null ? `&rx=${rx}` : ''}`,
    ),
  /** A sticker, by its `pack/slot` id. */
  sticker: (crew: string, sticker: string, replyTo?: number) =>
    api.post<{ message: CrewMessage }>(`/crews/${id(crew)}/messages`, replyTo ? { sticker, replyTo } : { sticker }),
  react: (crew: string, message: number, emoji: string) =>
    api.post<{ messageId: number; reactions: CrewReaction[] }>(`/crews/${id(crew)}/messages/${message}/reactions`, { emoji }),
  unreact: (crew: string, message: number, emoji: string) =>
    api.del<{ messageId: number; reactions: CrewReaction[] }>(
      `/crews/${id(crew)}/messages/${message}/reactions?emoji=${encodeURIComponent(emoji)}`,
    ),
  say: (crew: string, text: string, replyTo?: number) =>
    api.post<{ message: CrewMessage }>(
      `/crews/${id(crew)}/messages`,
      replyTo ? { text, replyTo } : { text },
    ),
  pin: (crew: string, messageId: number | null) =>
    api.post<{ pinnedMessageId: number | null }>(`/crews/${id(crew)}/pin`, { messageId }),
  call: (crew: string, call: CrewCall, text?: string) =>
    api.post<{ message: CrewMessage }>(
      `/crews/${id(crew)}/messages`,
      text ? { call, text } : { call },
    ),
  copied: (crew: string, message: number, signature: string, sizeUsd: number | null) =>
    api.post<{ copyCount: number }>(`/crews/${id(crew)}/messages/${message}/copies`, {
      signature,
      sizeUsd,
    }),
  leaderboard: () => api.get<{ leaders: Leader[] }>('/crews/leaderboard'),
  trader: (wallet: string) => api.get<TraderProfile>(`/traders/${id(wallet)}`),
  feed: (after?: number) =>
    api.get<{ calls: FeedCall[] }>(`/crews/feed?limit=30${after ? `&after=${after}` : ''}`),
};

/**
 * A call's side in Nick's words (2026-11-21): BUY and SELL everywhere, a perp's long and short included. A prediction's
 * YES and NO stay as they are.
 */
export function sideWord(side: string): string {
  if (side === 'long') return 'BUY';
  if (side === 'short') return 'SELL';
  return side.toUpperCase();
}

/** "BUY SOL 3×" — a call in the fewest words. */
export function callTitle(call: CrewCall) {
  const market = call.kind === 'memes' ? `${call.market.slice(0, 4)}…` : call.market;
  return `${sideWord(call.side)} ${market}${call.leverage ? ` ${call.leverage}×` : ''}`;
}

/** "2m", "3h", "Mon" — the timestamp a chat list shows. */
export { youIn } from './youIn';

export function since(iso: string, now = Date.now()) {
  const m = Math.max(0, (now - Date.parse(iso)) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short' });
}

/** The crew's handle as a lowercase slug of its name. */
export function handleFrom(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
}
