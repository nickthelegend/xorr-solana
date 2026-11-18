/**
 * Follows and direct messages (2026-11-19, `server/src/routes/social.ts`): Instagram's inbox, for traders.
 *
 * A follow is a request until the person followed accepts it. A message needs a follow one of the two has accepted;
 * without one the server answers 403 with the reason, which the thread shows.
 */
import { api } from '@/data/api';

export type FollowState = 'none' | 'pending' | 'accepted';
export type Relationship = { following: FollowState; followsYou: FollowState; canMessage: boolean; isMe?: boolean };
export type Person = { wallet: string | null; displayName: string | null; handle: string | null };
export type DirectMessage = { id: string; body: string; at: string; fromMe: boolean; readAt: string | null };
export type Thread = { with: Person; last: { body: string; at: string; fromMe: boolean }; unread: number };

const enc = encodeURIComponent;

export const socialApi = {
  relationship: (wallet: string) => api.get<Relationship>(`/social/relationship/${enc(wallet)}`),
  follow: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}`, {}),
  unfollow: (wallet: string) => api.del<Relationship>(`/social/follow/${enc(wallet)}`),
  accept: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}/accept`, {}),
  decline: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}/decline`, {}),
  requests: () => api.get<{ requests: (Person & { at: string })[] }>('/social/requests'),
  threads: () => api.get<{ threads: Thread[]; unread: number }>('/social/dm'),
  thread: (wallet: string) =>
    api.get<Relationship & { with: Person; messages: DirectMessage[] }>(`/social/dm/${enc(wallet)}`),
  send: (wallet: string, body: string) => api.post<{ message: DirectMessage }>(`/social/dm/${enc(wallet)}`, { body }),
};

/** What to call someone: their name, else @handle, else the short wallet. */
export function personName(p: Person | null | undefined, wallet?: string | null): string {
  const w = p?.wallet ?? wallet ?? '';
  return p?.displayName ?? (p?.handle ? `@${p.handle}` : null) ?? (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : 'Someone');
}
