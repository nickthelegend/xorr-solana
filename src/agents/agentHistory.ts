/**
 * One agent's recorded record over time (2026-11-20), as the executor keeps it (`server/src/routes/agent-history.ts`).
 *
 * The scheduler writes each hired agent's 30-day P&L, trades, win rate and own-wallet USDC into `agent_snapshots` every
 * 15 minutes. Nothing is back-filled: a series starts the first time it was recorded, so a new agent has no curve, and
 * the profile says so rather than drawing a flat line it never measured.
 */
import { api } from '@/data/api';

export type AgentRange = '1D' | '1W' | '1M' | 'ALL';
export type AgentPoint = { at: number; pnlUsd: number; trades: number; win: number; walletUsdc: number | null };
export type AgentHistory = { agent: string; range: AgentRange; points: AgentPoint[]; everyMs: number };

export const AGENT_RANGES: readonly { value: AgentRange; label: string }[] = [
  { value: '1D', label: '1D' },
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: 'ALL', label: 'All' },
];

/** `agent` is the persona id (`momentum-scout`) or a made agent's `custom:…` id, as `/agents` sends it. */
export function agentHistory(agent: string, range: AgentRange): Promise<AgentHistory> {
  return api.get<AgentHistory>(`/agents/history/${encodeURIComponent(agent)}?range=${range}`);
}

/** `AAyK…Lh1A` */
export function shortAddress(a: string | null | undefined): string {
  return a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
}
