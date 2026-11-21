/**
 * Chats and clubs (2026-11-21, `server/src/routes/clubs.ts`): the reads behind the Telegram-style chat list, a club's
 * profile, and agents in clubs. Every route needs a session.
 */
import { api } from '@/data/api';
import type { CrewCall, CrewPrivacy, CrewRole } from '@/crew/api';

export type Sender = { isMe: boolean; name: string; agent: { id: string; name: string; art: string | null } | null };
export type LastMessage = {
  id: number;
  kind: string | null;
  text: string;
  call: CrewCall | null;
  createdAt: string;
  sender: Sender;
};
export type ChatClub = {
  id: string;
  name: string;
  handle: string;
  privacy: CrewPrivacy;
  role: CrewRole;
  memberCount: number;
  agentCount: number;
  unread: number;
  unreadCalls: number;
  pinnedAt: string | null;
  muted: boolean;
  last: LastMessage | null;
  createdAt: string;
};
export type ChatDm = {
  wallet: string;
  name: string;
  handle: string | null;
  avatar: string | null;
  last: { kind: string; body: string; at: string; fromMe: boolean };
  unread: number;
  pinnedAt: string | null;
  muted: boolean;
};
export type ChatPref = { pinnedAt: string | null; muted: boolean };
export type ChatsList = { clubs: ChatClub[]; dms: ChatDm[]; agents: Record<string, ChatPref>; unread: number };

export type ChatPerson = { name: string; handle: string | null; avatar: string | null; wallet: string };
export type SearchHit = {
  chat: string;
  title: string;
  clubId: string | null;
  wallet: string | null;
  message: LastMessage;
};
export type ChatSearch = {
  clubs: { id: string; name: string; handle: string; privacy: CrewPrivacy; role: CrewRole | null; memberCount: number }[];
  people: ChatPerson[];
  messages: SearchHit[];
};

export type ClubCall = { id: number; call: CrewCall; createdAt: string; agent: { id: string; name: string } | null };
export type TopClub = {
  id: string;
  name: string;
  handle: string;
  about: string;
  privacy: CrewPrivacy;
  myRole: CrewRole | null;
  memberCount: number;
  callCount: number;
  agentCount: number;
  copies30d: number;
  lastAt: string | null;
  calls30d: ClubCall[];
};
export type ClubCard = {
  calls30d: ClubCall[];
  copies30d: number;
  copiers30d: number;
  people: Record<string, { name: string; handle: string | null; avatar: string | null; wallet: string | null }>;
  pinned: LastMessage | null;
};
export type ClubAgent = {
  id: string;
  name: string;
  art: string;
  owner: { wallet: string; name: string };
  mine: boolean;
  addedAt: string;
  calls: number;
};
export type ClubAgents = {
  agents: ClubAgent[];
  hired: { id: string; name: string; art: string; added: boolean }[];
  canAdd: boolean;
};

const enc = encodeURIComponent;

export const chatsApi = {
  list: () => api.get<ChatsList>('/chats'),
  unread: () => api.get<{ clubs: number; dms: number; unread: number }>('/chats/unread'),
  read: (chat: string) => api.post<{ chat: string }>('/chats/read', { chat }),
  prefs: (chat: string, change: { pinned?: boolean; muted?: boolean }) =>
    api.post<{ chat: string; pinnedAt: string | null; muted: boolean }>('/chats/prefs', { chat, ...change }),
  search: (q: string) => api.get<ChatSearch>(`/chats/search?q=${enc(q.trim())}`),
  people: (q = '') =>
    api.get<{ people: (ChatPerson & { canMessage: boolean })[] }>(`/chats/people${q.trim() ? `?q=${enc(q.trim())}` : ''}`),
  top: (q = '') => api.get<{ clubs: TopClub[] }>(`/clubs/top${q.trim() ? `?q=${enc(q.trim())}` : ''}`),
  card: (club: string) => api.get<ClubCard>(`/clubs/${enc(club)}/card`),
  agents: (club: string) => api.get<ClubAgents>(`/clubs/${enc(club)}/agents`),
  addAgent: (club: string, agentId: string) =>
    api.post<{ added: { id: string; name: string } }>(`/clubs/${enc(club)}/agents`, { agentId }),
  removeAgent: (club: string, agentId: string) =>
    api.del<{ removed: string }>(`/clubs/${enc(club)}/agents/${enc(agentId)}`),
};
