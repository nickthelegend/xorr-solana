"use client";
/**
 * The Strategy Market's calls (2026-11-19), the same routes the phone calls (`src/strategyMarket/api.ts`), and the read
 * hooks the pages share. Public reads still carry the session, so an author sees their own sealed rules.
 */
import { useMemo } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type {
  BacktestResult,
  ComposeResult,
  Earnings,
  InstrumentKind,
  Limits,
  MySubscription,
  Rules,
  ServerSort,
  StrategyPrice,
  StrategyView,
  Subscription,
  Verdict,
  Verification,
} from "@/lib/strategies";
import { browseQuery, type BrowseList, type BrowseQuery, type MarketStats, type ReportDetail } from "./report";

const enc = encodeURIComponent;

/** The unsigned USDC transfer that pays accrued fees to one creator (`fees.ts` prepareSettlement): nothing was sent. */
export type PreparedSettlement = {
  signing: "wallet";
  sent: false;
  feeIds: string[];
  usdc: number;
  from: string;
  to: string;
  mint: string;
  cluster: string;
  prepared: { transaction: string; blockhash: string; lastValidBlockHeight: number };
  note: string;
};

export const market = {
  list: (q: { sort: ServerSort; kind?: InstrumentKind; verdict?: Verdict }) => {
    const p = new URLSearchParams({ sort: q.sort, limit: "100" });
    if (q.kind) p.set("kind", q.kind);
    if (q.verdict) p.set("verdict", q.verdict);
    return api.get<BrowseList>(`/market/strategies?${p.toString()}`);
  },
  /** A browse view with the KPI filters and every sort the server takes (5005fec); `listed` counts before the KPI filters. */
  browse: (q: BrowseQuery) => api.get<BrowseList>(`/market/strategies?${browseQuery(q)}`),
  /** The market in counts: tested, listed, verdicts, anchored, subscribers. */
  stats: () => api.get<MarketStats>("/market/strategies/stats"),
  /** The detail, with the backtest's trade aggregates and drawdown, and its trades where the rules are visible. */
  get: (id: string) => api.get<ReportDetail>(`/market/strategies/${enc(id)}`),
  verify: (id: string) => api.get<Verification>(`/market/strategies/${enc(id)}/verify`),
  compose: (prompt: string) => api.post<ComposeResult>("/strategies/compose", { prompt }),
  backtest: (strategyId: string) => api.post<BacktestResult>("/strategies/backtest", { strategyId }),
  /** A real re-run on real candles of changed rules; the server saves it as the caller's own draft. */
  rerun: (rules: Rules, title?: string) => api.post<BacktestResult>("/strategies/backtest", { rules, ...(title ? { title } : {}) }),
  fork: (id: string) => api.post<{ strategy: StrategyView }>(`/strategies/${enc(id)}/fork`, {}),
  unlist: (id: string) => api.post<{ strategy: StrategyView; subscriptionsEnded: number }>(`/strategies/${enc(id)}/unlist`, {}),
  prepareSettlement: (feeIds: string[]) => api.post<PreparedSettlement>("/me/strategy-fees/prepare-settlement", { feeIds }),
  confirmSettlement: (feeIds: string[], signature: string) =>
    api.post<{ ok: true; settledUsdc: number; signature: string }>("/me/strategy-fees/confirm-settlement", { feeIds, signature }),
  publish: (id: string, body: { price: StrategyPrice; sealed: boolean; title?: string; about?: string }) =>
    api.post<{ strategy: StrategyView }>(`/strategies/${enc(id)}/list`, body),
  subscribe: (id: string, body: { budgetUsdc: number; limits: Limits; autoExecute: boolean; agentId?: string }) =>
    api.post<{ subscription: Subscription }>(`/market/strategies/${enc(id)}/subscribe`, body),
  unsubscribe: (id: string, agentId?: string | null) =>
    api.del<{ ok: true; subscription: Subscription }>(`/market/strategies/${enc(id)}/subscribe${agentId ? `?agentId=${enc(agentId)}` : ""}`),
  mine: () => api.get<{ strategies: StrategyView[] }>("/me/market-strategies"),
  subscriptions: (status: "active" | "cancelled" | "all" = "active") =>
    api.get<{ subscriptions: MySubscription[] }>(`/me/subscriptions?status=${status}`),
  earnings: () => api.get<Earnings>("/me/strategy-earnings"),
  logos: (symbols: string[]) => api.get<Record<string, { url: string | null }>>(`/market/logos?symbols=${enc(symbols.join(","))}`),
};

/** Cache keys, so a write can refresh exactly the reads it changed. */
export const KEYS = {
  list: (sort: ServerSort, kind?: InstrumentKind, verdict?: Verdict) => `strategies:list:${sort}:${kind ?? ""}:${verdict ?? ""}`,
  browse: (q: BrowseQuery) => `strategies:browse:${browseQuery(q)}`,
  stats: "strategies:stats",
  detail: (id: string) => `strategies:detail:${id}`,
  verify: (id: string) => `strategies:verify:${id}`,
  mine: "strategies:mine",
  subscriptions: "strategies:subscriptions",
  earnings: "strategies:earnings",
};

/**
 * Real logos for what strategies trade, from `/market/logos` (the registries the phone reads). A symbol the server could
 * not resolve stays absent, and the mark shows its initial rather than another asset's logo.
 */
export function useLogos(symbols: readonly string[]): Record<string, string | null> {
  const list = useMemo(() => [...new Set(symbols)].sort(), [symbols]);
  const key = list.length ? `logos:${list.join(",")}` : null;
  const res = useApi(key, () => market.logos(list), { staleMs: 30 * 60_000 });
  return useMemo(() => {
    const out: Record<string, string | null> = {};
    for (const s of list) if (res.data?.[s]) out[s] = res.data[s]!.url;
    return out;
  }, [list, res.data]);
}
