/**
 * What subscribers owe creators, and the separate, wallet-signed step that pays it (2026-11-18).
 *
 * Fees ACCRUE in `strategy_fees`, one row per subscription and period:
 *  - monthly: the listing's price for each started 30-day period of an active subscription, the first on subscribing;
 *  - performance: the listing's share of the subscription's paper profit above its high-water mark, at each exit.
 *
 * SETTLEMENT is real USDC moving from the subscriber's wallet, so it is never done here. Since 2026-11-20 it is two
 * transfers in one transaction: the creator's net, and XORR's marketplace fee to the treasury (`market-fee.ts`). `prepare`
 * builds the unsigned SPL transfers through the same `prepareTrade` path every wallet-signed order uses (fresh
 * blockhash, compute budget, simulation of the exact bytes) and hands it back to be signed; `confirmSettled` marks the
 * rows settled only after reading those transfers back from the chain.
 */
import { randomUUID } from 'node:crypto';
import { PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type pg from 'pg';
import { pool, query } from '../db/index.js';
import { connection } from '../solana/connection.js';
import { activeClusterKey, getClusterConfig } from '../solana/clusters.js';
import { prepareTrade, type PreparedTrade } from '../trade/pipeline.js';
import type { Price } from './store.js';
import { marketFeePct, type FeeSplit } from './market-fee.js';

const MONTH_MS = 30 * 86_400_000;

export type SubscriptionRow = {
  id: string;
  strategy_id: string;
  subscriber_user_id: string;
  subscriber_wallet_id: string;
  agent_id: string | null;
  budget_usdc: string;
  limits: SubscriptionLimits;
  auto_execute: boolean;
  price: Price;
  status: 'active' | 'cancelled';
  paper_pnl_usdc: string;
  high_water_usdc: string;
  started_at: Date;
  cancelled_at: Date | null;
  cancel_reason: string | null;
};

export type SubscriptionLimits = {
  maxUsdcPerTrade?: number;
  maxLeverage?: number;
  kinds?: ('xstock' | 'perp' | 'sol')[];
  dailyLossStopUsdc?: number;
  /** Stop copying once the paper P&L is down this share of the budget, in percent. */
  stopLossPct?: number;
};

type Exec = Pick<pg.PoolClient, 'query'> | Pick<pg.Pool, 'query'>;

/** Every started 30-day period of an active monthly subscription that has no fee row yet. */
export async function accrueMonthly(db: Exec, sub: SubscriptionRow, creatorUserId: string, now = Date.now()): Promise<number> {
  if (sub.price.kind !== 'monthly' || sub.status !== 'active') return 0;
  const periods = Math.floor((now - new Date(sub.started_at).getTime()) / MONTH_MS) + 1;
  let added = 0;
  for (let k = 0; k < periods; k++) {
    const from = new Date(new Date(sub.started_at).getTime() + k * MONTH_MS);
    const res = await db.query(
      `INSERT INTO strategy_fees (id, subscription_id, strategy_id, subscriber_wallet_id, creator_user_id, kind, period, usdc, basis)
       VALUES ($1,$2,$3,$4,$5,'monthly',$6,$7,$8) ON CONFLICT (subscription_id, period) DO NOTHING`,
      [
        randomUUID(),
        sub.id,
        sub.strategy_id,
        sub.subscriber_wallet_id,
        creatorUserId,
        `month:${k + 1}`,
        sub.price.usdc,
        JSON.stringify({ periodStart: from.toISOString(), periodEnd: new Date(from.getTime() + MONTH_MS).toISOString(), usdcPerMonth: sub.price.usdc, marketFeePct: marketFeePct() }),
      ],
    );
    added += res.rowCount ?? 0;
  }
  return added;
}

/**
 * A closed trade's paper P&L, booked against the subscription; a performance fee on any new high above the mark.
 * Returns the fee accrued (0 for none).
 */
export async function accruePerformance(
  db: Exec,
  sub: SubscriptionRow,
  creatorUserId: string,
  pnlUsdc: number,
  seq: number,
): Promise<number> {
  const before = Number(sub.paper_pnl_usdc);
  const mark = Number(sub.high_water_usdc);
  const after = before + pnlUsdc;
  const newHigh = Math.max(mark, after);
  await db.query(`UPDATE strategy_subscriptions SET paper_pnl_usdc = $2, high_water_usdc = $3 WHERE id = $1`, [sub.id, after, newHigh]);
  sub.paper_pnl_usdc = String(after);
  sub.high_water_usdc = String(newHigh);
  if (sub.price.kind !== 'performance' || after <= mark) return 0;
  const fee = Number((((after - mark) * sub.price.pctOfProfit) / 100).toFixed(6));
  if (!(fee > 0)) return 0;
  await db.query(
    `INSERT INTO strategy_fees (id, subscription_id, strategy_id, subscriber_wallet_id, creator_user_id, kind, period, usdc, basis)
     VALUES ($1,$2,$3,$4,$5,'performance',$6,$7,$8) ON CONFLICT (subscription_id, period) DO NOTHING`,
    [
      randomUUID(),
      sub.id,
      sub.strategy_id,
      sub.subscriber_wallet_id,
      creatorUserId,
      `signal:${seq}`,
      fee,
      JSON.stringify({ paperPnlBefore: before, paperPnlAfter: after, highWaterBefore: mark, pctOfProfit: sub.price.pctOfProfit, marketFeePct: marketFeePct() }),
    ],
  );
  return fee;
}

/** The leader's sweep: each active monthly subscription's newly started periods. */
export async function feeSweep(db: Exec = pool): Promise<number> {
  const subs = await query<SubscriptionRow & { creator: string }>(
    `SELECT s.*, m.author_user_id AS creator FROM strategy_subscriptions s JOIN market_strategies m ON m.id = s.strategy_id
      WHERE s.status = 'active' AND s.price->>'kind' = 'monthly'`,
  );
  let n = 0;
  for (const s of subs) n += await accrueMonthly(db, s, s.creator);
  return n;
}

export class SettlementBlocked extends Error {
  readonly status = 409;
}

export type SettlementLeg = { role: 'creator' | 'treasury'; to: string; usdc: number };

export type PreparedSettlement = {
  signing: 'wallet';
  sent: false;
  feeIds: string[];
  /** What the subscriber pays: the creator's price, in full. */
  usdc: number;
  gross: number;
  marketFee: number;
  net: number;
  marketFeePct: number;
  from: string;
  /** The creator, paid the net. */
  to: string;
  /** XORR's treasury, paid the marketplace fee; null when the fee is zero. */
  treasury: string | null;
  transfers: SettlementLeg[];
  mint: string;
  cluster: string;
  prepared: PreparedTrade;
  note: string;
};

/** The two legs a settlement pays: the creator's net, and XORR's fee when there is one. */
export function settlementLegs(split: FeeSplit, creator: string, treasury: string | null): SettlementLeg[] {
  const legs: SettlementLeg[] = [{ role: 'creator', to: creator, usdc: split.net }];
  if (split.marketFee > 0) {
    if (!treasury) throw new SettlementBlocked('A marketplace fee is owed, and no treasury address was given to pay it to.');
    legs.push({ role: 'treasury', to: treasury, usdc: split.marketFee });
  }
  return legs.filter((l) => l.usdc > 0);
}

/**
 * The unsigned USDC transfers that settle these fees, in one transaction: the creator's net to the creator, XORR's
 * marketplace fee to the treasury, both from the subscriber, through the shared prepare path.
 */
export async function prepareSettlement(params: {
  fromAddress: string;
  creatorAddress: string;
  treasuryAddress: string | null;
  split: FeeSplit;
  feeIds: string[];
}): Promise<PreparedSettlement> {
  const cluster = getClusterConfig();
  const mint = new PublicKey(cluster.usdcMint);
  const from = new PublicKey(params.fromAddress);
  const fromAta = getAssociatedTokenAddressSync(mint, from, true, TOKEN_PROGRAM_ID);
  if (!(params.split.gross > 0)) throw new SettlementBlocked('There is nothing to settle.');
  const legs = settlementLegs(params.split, params.creatorAddress, params.treasuryAddress);
  const instructions = [];
  for (const leg of legs) {
    const to = new PublicKey(leg.to);
    const toAta = getAssociatedTokenAddressSync(mint, to, true, TOKEN_PROGRAM_ID);
    const amount = BigInt(Math.round(leg.usdc * 10 ** cluster.decimals.usdc));
    if (amount <= 0n) continue;
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(from, toAta, to, mint, TOKEN_PROGRAM_ID),
      createTransferCheckedInstruction(fromAta, mint, toAta, from, amount, cluster.decimals.usdc, [], TOKEN_PROGRAM_ID),
    );
  }
  const latest = await connection.getLatestBlockhash('confirmed');
  const message = new TransactionMessage({ payerKey: from, recentBlockhash: latest.blockhash, instructions }).compileToV0Message();
  let prepared: PreparedTrade;
  try {
    prepared = await prepareTrade({ transaction: new VersionedTransaction(message), conn: connection, mainnet: cluster.money === 'real' });
  } catch (e) {
    throw new SettlementBlocked(
      `BLOCKED: the settlement of ${params.split.gross.toFixed(6)} USDC from ${params.fromAddress} does not simulate on ${activeClusterKey()} (${e instanceof Error ? e.message : String(e)}). The wallet needs that much USDC and some SOL for the fee.`,
    );
  }
  return {
    signing: 'wallet',
    sent: false,
    feeIds: params.feeIds,
    usdc: params.split.gross,
    gross: params.split.gross,
    marketFee: params.split.marketFee,
    net: params.split.net,
    marketFeePct: params.split.marketFeePct,
    from: params.fromAddress,
    to: params.creatorAddress,
    treasury: legs.find((l) => l.role === 'treasury')?.to ?? null,
    transfers: legs,
    mint: mint.toBase58(),
    cluster: activeClusterKey(),
    prepared,
    note: 'Unsigned. Nothing was sent: sign it in your wallet and send it yourself, then report the signature to mark these fees settled.',
  };
}

/**
 * Mark fees settled from a transfer the chain confirms: it succeeded, moved at least each leg's USDC into that leg's
 * account, and took at least their sum out of `from`'s.
 */
export async function verifySettlementTransfer(signature: string, from: string, legs: readonly SettlementLeg[]): Promise<{ ok: true } | { ok: false; detail: string }> {
  const tx = await connection.getParsedTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null);
  if (!tx) return { ok: false, detail: 'The cluster has no transaction with that signature.' };
  if (tx.meta?.err) return { ok: false, detail: 'That transaction failed on chain.' };
  const mint = getClusterConfig().usdcMint;
  const delta = (owner: string) => {
    const pre = tx.meta?.preTokenBalances?.find((b) => b.owner === owner && b.mint === mint);
    const post = tx.meta?.postTokenBalances?.find((b) => b.owner === owner && b.mint === mint);
    return Number(post?.uiTokenAmount.uiAmount ?? 0) - Number(pre?.uiTokenAmount.uiAmount ?? 0);
  };
  // Owed per address: the treasury and the creator could be one address.
  const owed = new Map<string, number>();
  for (const l of legs) owed.set(l.to, (owed.get(l.to) ?? 0) + l.usdc);
  const total = legs.reduce((a, l) => a + l.usdc, 0);
  for (const [to, usdc] of owed) {
    const received = delta(to);
    if (received + 1e-6 < usdc) {
      const who = legs.find((l) => l.to === to)?.role === 'treasury' ? 'the XORR treasury' : 'the creator';
      return { ok: false, detail: `That transfer moved ${received.toFixed(6)} USDC to ${who}, not the ${usdc.toFixed(6)} owed.` };
    }
  }
  if (-delta(from) + 1e-6 < total) return { ok: false, detail: `That transfer took ${(-delta(from)).toFixed(6)} USDC from your wallet, not the ${total.toFixed(6)} owed.` };
  return { ok: true };
}
