/**
 * Closed beta, feedback and service status: the client for `/beta/*`, `/feedback` and the public `/health`.
 *
 * The server side is `server/src/routes/beta.ts`. Every route here except `/health` needs a session.
 */
import { api } from './api';
import { ApiError } from './apiError';
import type { Health } from './system';
import type { FeedbackKind } from '@/beta/gate';

export type InviteCode = {
  code: string;
  display: string;
  uses: number;
  maxUses: number;
  left: number;
  expiresAt: string | null;
  revoked: boolean;
  joined: number;
};

export type BetaMe = {
  gate: boolean;
  member: boolean;
  joinedAt: string | null;
  invitesPerMember: number;
  codes: InviteCode[];
  joinedFromMyCodes: number;
};

export type Redeemed = { member: true; joined: boolean; joinedAt: string };

export type FeedbackInput = {
  kind: FeedbackKind;
  text: string;
  screen?: string;
  appVersion?: string;
  platform?: string;
};

export const beta = {
  me: () => api.get<BetaMe>('/beta/me'),
  redeem: (code: string) => api.post<Redeemed>('/beta/redeem', { code }),
  feedback: (input: FeedbackInput) => api.post<{ id: number; createdAt: string }>('/feedback', input),
  /**
   * The executor's own health report, including when it says it is down.
   *
   * `/health` answers 503 when a critical dependency is down, and the body is still the whole report. Reading it only
   * from a 200 would turn "the database is down" into "couldn't load", which is the one moment the detail matters.
   */
  async status(): Promise<Health> {
    try {
      return await api.get<Health>('/health');
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as Partial<Health> | undefined) : undefined;
      if (e instanceof ApiError && e.status === 503 && Array.isArray(body?.dependencies)) return body as Health;
      throw e;
    }
  },
};
