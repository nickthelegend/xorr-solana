/**
 * Profiles (2026-11-19): the name, handle and bio a person picks (`server/src/routes/profiles.ts`), and finding people
 * by them.
 */
import { api } from '@/data/api';

export type Profile = {
  wallet: string | null;
  displayName: string | null;
  handle: string | null;
  bio: string | null;
  /** One of the mascot avatars (src/profile/avatars.ts), or null for the wallet's mark. */
  avatar?: string | null;
  updatedAt: string | null;
};

export type ProfileEdit = {
  displayName?: string | null;
  handle?: string | null;
  bio?: string | null;
  avatar?: string | null;
};

const enc = encodeURIComponent;

export const profileApi = {
  /** Your own profile; every field null before you set one. */
  me: () => api.get<Profile>('/profile'),
  /** Save it. A field left out is kept, an empty one cleared; a taken handle answers 409 handle_taken. */
  save: (edit: ProfileEdit) => api.put<Profile>('/profile', edit),
  /** People whose handle starts with, or whose name contains, the words. */
  people: (q: string) => api.get<{ people: Profile[] }>(`/people?q=${enc(q.trim())}`),
  /** The profile shown under a wallet; 404 when nobody set one there. */
  of: (wallet: string) => api.get<Profile>(`/people/${enc(wallet)}`),
};

export { cleanHandle, handleProblem } from './handle';
