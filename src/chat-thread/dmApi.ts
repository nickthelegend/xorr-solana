/**
 * A direct conversation's messages as the thread needs them (2026-11-21): stickers, replies and reactions on top of
 * `/social/dm/:wallet` (`server/src/routes/social.ts`). Follows and the inbox list stay in `src/social/api.ts`.
 */
import { api } from '@/data/api';
import type { Person, Relationship } from '@/social/api';
import type { ThreadReaction } from './model';

export type DmMessage = {
  id: string;
  kind?: 'text' | 'sticker';
  body: string;
  at: string;
  fromMe: boolean;
  readAt: string | null;
  replyTo?: { id: string; kind: 'text' | 'sticker'; body: string; fromMe: boolean } | null;
  reactions?: ThreadReaction[];
};

const enc = encodeURIComponent;

export const dmApi = {
  thread: (wallet: string) => api.get<Relationship & { with: Person; messages: DmMessage[] }>(`/social/dm/${enc(wallet)}`),
  say: (wallet: string, body: string, replyTo?: string) =>
    api.post<{ message: DmMessage }>(`/social/dm/${enc(wallet)}`, replyTo ? { body, replyTo: Number(replyTo) } : { body }),
  sticker: (wallet: string, sticker: string, replyTo?: string) =>
    api.post<{ message: DmMessage }>(`/social/dm/${enc(wallet)}`, replyTo ? { sticker, replyTo: Number(replyTo) } : { sticker }),
  react: (wallet: string, message: string, emoji: string) =>
    api.post<{ messageId: string; reactions: ThreadReaction[] }>(`/social/dm/${enc(wallet)}/messages/${enc(message)}/reactions`, { emoji }),
  unreact: (wallet: string, message: string, emoji: string) =>
    api.del<{ messageId: string; reactions: ThreadReaction[] }>(
      `/social/dm/${enc(wallet)}/messages/${enc(message)}/reactions?emoji=${enc(emoji)}`,
    ),
};
