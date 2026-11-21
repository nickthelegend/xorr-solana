/**
 * The chat list's rows, decided (2026-11-21): clubs, direct conversations and agents as one list, the way Telegram's is.
 *
 * Pure, so the list, the folders, the "at the top" row and the badge agree, and the rules can be tested without the app:
 * the XORR agent first, always; then the rows you pinned, in the order you pinned them; then everything else by its last
 * message, newest first. A muted row keeps its count but in grey, and adds nothing to the badge.
 */
import type { CrewCall } from '@/crew/api';
import { youIn } from '@/crew/youIn';
import type { ChatClub, ChatDm, ChatPref, LastMessage } from './api';

export type Folder = 'all' | 'clubs' | 'dms' | 'agents';
export type RowKind = 'xorr' | 'agent' | 'club' | 'dm';

export type ChatRowModel = {
  /** `xorr`, `agent:<name>`, `club:<id>` or `dm:<wallet>`: also the key the server keeps pins and mutes under. */
  key: string;
  kind: RowKind;
  title: string;
  /** Who said the last thing, when it was not you alone: "Kai", "Momentum Scout", "You". */
  who: string | null;
  /** What it was, in one line: words, "Sticker", or a call as "BUY NVDAx". */
  text: string;
  /** The last message was a trade call. */
  isCall: boolean;
  at: number | null;
  unread: number;
  /** A call nobody has opened yet: the lavender ring on the row's face in the top row. */
  unseenCall: boolean;
  pinnedAt: number | null;
  muted: boolean;
  club?: ChatClub;
  dm?: ChatDm;
  /** The agent's name, for an agent row. */
  agent?: string;
};

/** A sticker travels as its `pack/slot` id (`server/src/crew/chat.ts`); a list shows the word. */
const STICKER_ID = /^[a-z0-9]{2,20}\/\d{2}$/;
export const isSticker = (kind: string | null | undefined, text: string) => kind === 'sticker' || STICKER_ID.test(text.trim());

/**
 * A call in the fewest words, for a list: "BUY NVDAx", "SELL SOL 3×". The same words as `callTitle` in `@/crew/api` (a
 * perp's long and short read BUY and SELL, as everywhere), kept here so this module stays free of the API client and
 * testable on Node.
 */
export function callLine(call: CrewCall | null | undefined): string {
  if (!call) return 'Call';
  const market = call.kind === 'memes' ? `${call.market.slice(0, 4)}…` : call.market;
  const side = call.side === 'long' ? 'BUY' : call.side === 'short' ? 'SELL' : call.side.toUpperCase();
  return `${side} ${market}${call.leverage ? ` ${call.leverage}×` : ''}`;
}

/** A club's last message as one line and who said it. `me` is the reader's wallet, for the room's join lines. */
export function clubLine(last: LastMessage | null, me?: string | null): { who: string | null; text: string; isCall: boolean } {
  if (!last) return { who: null, text: '', isCall: false };
  const who = last.sender.isMe ? 'You' : last.sender.name;
  if (last.kind === 'system') return { who: null, text: youIn(last.text, me ?? undefined), isCall: false };
  if (last.kind === 'call') return { who, text: callLine(last.call), isCall: true };
  if (isSticker(last.kind, last.text)) return { who, text: 'Sticker', isCall: false };
  return { who, text: last.text, isCall: false };
}

export function dmLine(last: ChatDm['last']): { who: string | null; text: string } {
  return { who: last.fromMe ? 'You' : null, text: isSticker(last.kind, last.body) ? 'Sticker' : last.body };
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);

export function clubRow(c: ChatClub, me?: string | null): ChatRowModel {
  const line = clubLine(c.last, me);
  return {
    key: `club:${c.id}`,
    kind: 'club',
    title: c.name,
    ...line,
    at: time(c.last?.createdAt ?? c.createdAt),
    unread: c.unread,
    unseenCall: c.unreadCalls > 0,
    pinnedAt: time(c.pinnedAt),
    muted: c.muted,
    club: c,
  };
}

export function dmRow(d: ChatDm): ChatRowModel {
  return {
    key: `dm:${d.wallet}`,
    kind: 'dm',
    title: d.name,
    ...dmLine(d.last),
    isCall: false,
    at: time(d.last.at),
    unread: d.unread,
    unseenCall: false,
    pinnedAt: time(d.pinnedAt),
    muted: d.muted,
    dm: d,
  };
}

/** An agent's conversation, from the thread kept on this phone (`src/chat/conversations.ts`). */
export type AgentSummary = { agent: string; last?: { text: string; at: number; fromYou: boolean }; unread: number };

export function agentRow(s: AgentSummary, pref: ChatPref | undefined): ChatRowModel {
  return {
    key: `agent:${s.agent}`,
    kind: 'agent',
    title: s.agent,
    who: s.last?.fromYou ? 'You' : null,
    text: s.last?.text ?? '',
    isCall: false,
    at: s.last?.at ?? null,
    unread: s.unread,
    unseenCall: false,
    pinnedAt: time(pref?.pinnedAt),
    muted: !!pref?.muted,
    agent: s.agent,
  };
}

/** Pinned rows first, in the order they were pinned; then the rest by their last message, newest first. */
export function ordered(rows: readonly ChatRowModel[]): ChatRowModel[] {
  const pinned = rows.filter((r) => r.pinnedAt != null).sort((a, b) => a.pinnedAt! - b.pinnedAt!);
  const rest = rows.filter((r) => r.pinnedAt == null).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  return [...pinned, ...rest];
}

export function inFolder(row: ChatRowModel, folder: Folder): boolean {
  if (folder === 'all') return true;
  if (folder === 'clubs') return row.kind === 'club';
  if (folder === 'dms') return row.kind === 'dm';
  return row.kind === 'agent' || row.kind === 'xorr';
}

/** Rows whose title or last line has the words, for the list's search box. */
export function matches(row: ChatRowModel, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return `${row.title} ${row.who ?? ''} ${row.text} ${row.club?.handle ?? ''} ${row.dm?.handle ?? ''}`.toLowerCase().includes(t);
}

/** Every unread message a folder holds, leaving out what was muted: the count on its tab. */
export function folderUnread(rows: readonly ChatRowModel[], folder: Folder): number {
  return rows.filter((r) => inFolder(r, folder) && !r.muted).reduce((n, r) => n + r.unread, 0);
}

/** "3", "99+": a count that fits its pill. */
export function countLabel(n: number): string {
  return n > 99 ? '99+' : String(n);
}
