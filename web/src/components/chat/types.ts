/**
 * The chat contract as the server answers it since the clubs round (2026-11-21, `server/src/routes/crews.ts` and
 * `social.ts`, commit ab7a0dd): sticker messages (`kind: "sticker"`, the `pack/slot` id in the text), per-emoji
 * reactions with whether you are one of them, the agent that posted a call, the reactions cursor on a room's read, a
 * club's members online, and stickers, replies and reactions in direct messages.
 */
import type { CrewMessage, CrewRole, CrewSummary } from "@/lib/types";
import type { Person, Relationship } from "@/lib/social";

export type Reaction = { emoji: string; count: number; mine: boolean };
/** `art` names the persona whose mascot the app draws, or `custom:<id>` for an agent a person made. */
export type ClubAgent = { id: string; name: string; art: string | null };

export type ClubMessage = Omit<CrewMessage, "kind" | "replyTo"> & {
  kind: "text" | "call" | "system" | "sticker";
  agent?: ClubAgent | null;
  reactions?: Reaction[];
  replyTo?: (Omit<NonNullable<CrewMessage["replyTo"]>, "kind"> & { kind: ClubMessage["kind"] | null }) | null;
};

export type ClubRead = {
  messages: ClubMessage[];
  myRole: CrewRole | null;
  pinned?: ClubMessage | null;
  /** Messages whose reactions moved since the `rx` you passed. */
  reactions?: { messageId: number; reactions: Reaction[] }[];
  /** The cursor to pass as `rx` next time. */
  rx?: number;
};

export type ClubSummary = CrewSummary & { onlineCount?: number };

export type Dm = {
  id: string;
  kind?: "text" | "sticker";
  body: string;
  at: string;
  fromMe: boolean;
  readAt: string | null;
  replyTo?: { id: string; kind: "text" | "sticker"; body: string; fromMe: boolean } | null;
  reactions?: Reaction[];
};
export type DmThread = Relationship & { with: Person; messages: Dm[] };
export type DmSummary = { with: Person; last: { kind?: "text" | "sticker"; body: string; at: string; fromMe: boolean }; unread: number };
