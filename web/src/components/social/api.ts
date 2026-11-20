/**
 * The executor routes the people, inbox, leaderboard, safety and position pages read and write (2026-11-19). Every one
 * is an existing server route (`server/src/routes/{profiles,social,crews,index,withdrawals,strategies}.ts`), typed by
 * the shapes in `@/lib/social`. A 404 that means "nothing here" is read as null by `orNull`, never as an error.
 */
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import type {
  AlertRow,
  Delegation,
  DirectMessage,
  FeedCall,
  FollowRequest,
  Leader,
  Person,
  Profile,
  ProfileEdit,
  RawVenuePosition,
  Relationship,
  Thread,
  TraderProfile,
} from "@/lib/social";
import type { Agent, Fill, StrategyRun } from "@/lib/types";

const enc = encodeURIComponent;

export const notFound = (e: unknown) => e instanceof ApiError && e.status === 404;

/** A read that answers 404 for "nobody here", which is an answer rather than a failure. */
export async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

/** A Strategy Market listing, trimmed to what a profile row shows (`GET /market/strategies`). */
export type Listing = {
  id: string;
  title: string;
  about?: string;
  instrument: { kind: string; label: string };
  timeframe?: string;
  side?: string;
  status: string;
  subscribers: number;
  author: { wallet: string; isYou?: boolean; agent?: boolean };
  luck?: { verdict?: "luck" | "fragile" | "robust" | string; deflatedSharpe?: number; why?: string } | null;
  forward?: { daysLive?: number; returnPct?: number | null; closedTrades?: number; hitRatePct?: number | null } | null;
  backtest?: { metrics?: { sharpe?: number; winRatePct?: number; trades?: number; cagrPct?: number } } | null;
  listedAt?: string | null;
};

export type AllowlistRead = { coolingOffHours: number; serverTime: number; addresses: { address: string; label?: string | null; unlocksAt?: number | null }[] };
export type StrategyRow = { id: string; state?: string; name?: string };
export type Health = { ok: boolean; status: string; chain?: string; version?: string | null; uptimeSec?: number; delegation?: string };

export const social = {
  // Profiles
  me: () => api.get<Profile>("/profile"),
  save: (edit: ProfileEdit) => api.put<Profile>("/profile", edit),
  person: (wallet: string) => orNull(api.get<Profile>(`/people/${enc(wallet)}`)),
  search: (q: string) => api.get<{ people: Profile[] }>(`/people?q=${enc(q.trim())}`),
  trader: (wallet: string) => orNull(api.get<TraderProfile>(`/traders/${enc(wallet)}`)),
  /** The agents someone runs, with their record and never their limits (`server/src/agents/routes.ts`). */
  agentsOf: (wallet: string) => api.get<{ agents: Agent[] }>(`/people/${enc(wallet)}/agents`),

  // Follows and messages
  relationship: (wallet: string) => orNull(api.get<Relationship>(`/social/relationship/${enc(wallet)}`)),
  follow: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}`, {}),
  unfollow: (wallet: string) => api.del<Relationship>(`/social/follow/${enc(wallet)}`),
  accept: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}/accept`, {}),
  decline: (wallet: string) => api.post<Relationship>(`/social/follow/${enc(wallet)}/decline`, {}),
  requests: () => api.get<{ requests: FollowRequest[] }>("/social/requests"),
  threads: () => api.get<{ threads: Thread[]; unread: number }>("/social/dm"),
  thread: (wallet: string) => orNull(api.get<Relationship & { with: Person; messages: DirectMessage[] }>(`/social/dm/${enc(wallet)}`)),
  send: (wallet: string, body: string) => api.post<{ message: DirectMessage }>(`/social/dm/${enc(wallet)}`, { body }),

  // Crews and callers
  leaders: () => api.get<{ leaders: Leader[] }>("/crews/leaderboard"),
  feed: () => api.get<{ calls: FeedCall[] }>("/crews/feed?limit=30"),

  // Notifications
  alerts: () => api.get<AlertRow[]>("/alerts"),
  createAlert: (body: { kind: "price"; symbol: string; name: string; detail: string; config: Record<string, number> }) => api.post<AlertRow>("/alerts", body),
  setAlert: (id: string, enabled: boolean) => api.post<AlertRow>(`/alerts/${enc(id)}`, { enabled }),
  deleteAlert: (id: string) => api.del<unknown>(`/alerts/${enc(id)}`),

  // Positions
  venuePositions: (venue: string, owner: string) =>
    api.get<{ positions: RawVenuePosition[]; cluster?: string }>(`/perps/${enc(venue)}/positions?owner=${enc(owner)}`),
  fill: (signature: string) => orNull(api.get<Fill>(`/trade/fills/${enc(signature)}`)),
  ohlc: (symbol: string, days: number) => api.get<{ rows: [number, number, number, number, number][] }>(`/market/ohlc?symbol=${enc(symbol)}&days=${days}`),
  listings: () => api.get<{ total: number; strategies: Listing[] }>("/market/strategies"),

  // Safety
  delegation: () => api.get<Delegation | null>("/delegation"),
  allowlist: () => api.get<AllowlistRead>("/withdrawal-addresses"),
  strategies: () => api.get<StrategyRow[]>("/strategies"),
  runs: (limit = 5) => api.get<StrategyRun[]>(`/runs?limit=${limit}`),
  health: () => api.get<Health>("/health"),
};
