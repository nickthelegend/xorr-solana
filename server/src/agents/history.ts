/**
 * Each agent's record over time (2026-11-14).
 *
 * `/agents/leaderboard` computes an agent's 30-day P&L, trades and win rate from the wallet's real fills when asked
 * (`leaderboard.ts`) and kept nothing, so the arena could rank agents but never chart one. The scheduler's leader now
 * writes that same record into `agent_snapshots` every 15 minutes for each wallet with an agent hired or on the board,
 * with the USDC in the agent's own wallet when it has one (`wallet.ts`). Nothing is back-filled: a series starts the
 * first time it was recorded, and a gap is a time nothing could be read.
 */
import { query } from '../db/index.js';
import { THIS_CHAIN } from '../db/chain-scope.js';
import { log } from '../http/request-id.js';
import { ON_SOLANA } from '../solana/clusters.js';
import { agentRecords } from './leaderboard.js';
import { readAgentWallet } from './wallet.js';

export const AGENT_SNAPSHOT_EVERY_MS = 15 * 60_000;

export type AgentPoint = { at: number; pnlUsd: number; trades: number; win: number; walletUsdc: number | null };

const RANGES = { '1D': 86_400_000, '1W': 7 * 86_400_000, '1M': 30 * 86_400_000, ALL: null } as const;
export type AgentRange = keyof typeof RANGES;
export const isAgentRange = (r: string): r is AgentRange => Object.hasOwn(RANGES, r);

/** Record every agent on this wallet that is hired or has traded in the window. Returns how many rows were kept. */
export async function snapshotAgents(wallet: { id: string; address: string }): Promise<number> {
  const [records, rows] = await Promise.all([
    agentRecords(wallet.id),
    query<{ id: string; persona_id: string; hired: boolean }>(
      `SELECT id, persona_id, hired FROM agents WHERE wallet_id = $1`,
      [wallet.id],
    ),
  ]);
  const byPersona = new Map(rows.map((r) => [r.persona_id, r]));
  let kept = 0;
  for (const [agent, rec] of records) {
    const row = byPersona.get(agent);
    if (!row?.hired && rec.trades === 0) continue;
    let walletUsdc: number | null = null;
    if (row?.hired && ON_SOLANA) {
      try {
        const w = await readAgentWallet(wallet.address, row.id);
        walletUsdc = w.exists ? w.usdc : null;
      } catch {
        walletUsdc = null;
      }
    }
    await query(
      `INSERT INTO agent_snapshots (wallet_id, agent, pnl_usd, trades, win_pct, wallet_usdc) VALUES ($1, $2, $3, $4, $5, $6)`,
      [wallet.id, agent, rec.pnl30d, rec.trades, rec.win, walletUsdc],
    );
    kept += 1;
  }
  return kept;
}

let sweeping = false;

/** Snapshot the wallets that are due: an agent hired or a filled agent trade in 30 days, nothing kept in 15 minutes. */
export async function agentSnapshotSweep(limit = 10): Promise<{ wallets: number; rows: number; failed: number }> {
  if (sweeping) return { wallets: 0, rows: 0, failed: 0 };
  sweeping = true;
  try {
    const due = await query<{ id: string; address: string }>(
      `SELECT w.id, w.address FROM wallets w
        WHERE w.address ~ ${ON_SOLANA ? "'^[1-9A-HJ-NP-Za-km-z]{32,44}$'" : "'^0x[0-9a-fA-F]{40}$'"}
          AND (EXISTS (SELECT 1 FROM agents a WHERE a.wallet_id = w.id AND a.hired)
            OR EXISTS (SELECT 1 FROM strategies s JOIN strategy_runs r ON r.strategy_id = s.id
                        WHERE s.wallet_id = w.id AND s.chain = ${THIS_CHAIN} AND r.status = 'filled'
                          AND r.started_at > now() - interval '30 days'))
          AND NOT EXISTS (SELECT 1 FROM agent_snapshots x
                           WHERE x.wallet_id = w.id AND x.chain = ${THIS_CHAIN}
                             AND x.at > now() - make_interval(secs => $2))
        ORDER BY w.active_at DESC NULLS LAST
        LIMIT $1`,
      [limit, AGENT_SNAPSHOT_EVERY_MS / 1000 - 30],
    );
    let rows = 0;
    let failed = 0;
    for (const w of due) {
      try {
        rows += await snapshotAgents(w);
      } catch (e) {
        failed += 1;
        log.warn(`[agent-snapshot] nothing kept for wallet ${w.id}: ${e instanceof Error ? e.message : e}`);
      }
    }
    return { wallets: due.length, rows, failed };
  } finally {
    sweeping = false;
  }
}

/** One agent's recorded points on this wallet and chain, oldest first. */
export async function agentHistory(walletId: string, agent: string, range: AgentRange, now = Date.now()): Promise<AgentPoint[]> {
  const ms = RANGES[range];
  const since = ms === null ? null : new Date(now - ms);
  const rows = await query<{ at: Date; pnl_usd: string; trades: number; win_pct: number; wallet_usdc: string | null }>(
    `SELECT at, pnl_usd, trades, win_pct, wallet_usdc FROM agent_snapshots
      WHERE wallet_id = $1 AND chain = ${THIS_CHAIN} AND agent = $2 AND ($3::timestamptz IS NULL OR at >= $3)
      ORDER BY at ASC
      LIMIT 3000`,
    [walletId, agent, since],
  );
  return rows.map((r) => ({
    at: new Date(r.at).getTime(),
    pnlUsd: Number(r.pnl_usd),
    trades: r.trades,
    win: r.win_pct,
    walletUsdc: r.wallet_usdc == null ? null : Number(r.wallet_usdc),
  }));
}

/** Every agent's P&L over the last week, thinned to at most `max` points each, for the leaderboard glyphs. */
export async function agentSparklines(walletId: string, max = 32): Promise<Record<string, { at: number[]; pnlUsd: number[] }>> {
  const rows = await query<{ agent: string; at: Date; pnl_usd: string }>(
    `SELECT agent, at, pnl_usd FROM agent_snapshots
      WHERE wallet_id = $1 AND chain = ${THIS_CHAIN} AND at > now() - interval '7 days'
      ORDER BY agent, at ASC`,
    [walletId],
  );
  const by = new Map<string, { at: number; v: number }[]>();
  for (const r of rows) {
    const list = by.get(r.agent) ?? [];
    list.push({ at: new Date(r.at).getTime(), v: Number(r.pnl_usd) });
    by.set(r.agent, list);
  }
  const out: Record<string, { at: number[]; pnlUsd: number[] }> = {};
  for (const [agent, list] of by) {
    const step = list.length <= max ? 1 : (list.length - 1) / (max - 1);
    const picked = list.length <= max ? list : Array.from({ length: max }, (_, i) => list[Math.round(i * step)]!);
    out[agent] = { at: picked.map((p) => p.at), pnlUsd: picked.map((p) => p.v) };
  }
  return out;
}
