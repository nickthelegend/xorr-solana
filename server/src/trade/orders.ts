import { VersionedTransaction, type Connection } from '@solana/web3.js';
import { assertTradeAccess, type TradeAccess } from './access.js';
import type { PreparedTrade } from './pipeline.js';
import { sendTrade, signedTradeSignature, TradePendingError, type TradeReceipt } from './sender.js';
import { recordFill, type FillOrder } from './fills.js';
import { awaitOutcome, claimOrder, insertOrder, loadOrder, outcomeBySignature, settleOrder } from './prepared-store.js';
import { log } from '../http/request-id.js';

export { pruneExpiredOrders } from './prepared-store.js';

/** The network the prepared bytes were simulated on. Only XORR Markets in test mUSDC use devnet. */
export type TradeCluster = 'mainnet-beta' | 'devnet';
type Order = {
  predictionVenue?: 'jupiter';
  prepared: PreparedTrade;
  /** What the person asked for, booked in their trade history when the chain confirms it. */
  fill?: FillOrder;
  /** Absent on every order before 2026-11-29, which were all mainnet. */
  cluster?: TradeCluster;
};
/** How a send ended, kept on the order so a retry on any API copy gets the same answer and never a second send. */
type Outcome = { receipt: TradeReceipt } | { error: string; pending?: string };
const TTL_MS = 10 * 60_000;
/** Longest a retry waits for the copy that claimed the order: the 60 s confirmation window plus the broadcast. */
const CLAIM_WAIT_MS = 75_000;

/**
 * An ephemeral handle to the exact simulated bytes, bound to the authenticated wallet.
 *
 * Stored in Postgres (`prepared_orders`), not in this process: the send may reach another API copy.
 */
export async function registerTrade(
  owner: string,
  prepared: PreparedTrade,
  predictionVenue?: 'jupiter',
  fill?: FillOrder,
  cluster: TradeCluster = 'mainnet-beta',
): Promise<string> {
  const transaction = VersionedTransaction.deserialize(Buffer.from(prepared.transaction, 'base64'));
  if (transaction.message.staticAccountKeys[0]?.toBase58() !== owner)
    throw new Error('Trade payer does not match wallet');
  const order: Order = { predictionVenue, prepared, fill, ...(cluster === 'devnet' ? { cluster } : {}) };
  return insertOrder('trade', owner, order, TTL_MS, 1_000, 'Too many prepared trades; try again shortly');
}

function answer(outcome: Outcome): TradeReceipt {
  if ('receipt' in outcome) return outcome.receipt;
  if (outcome.pending) throw new TradePendingError(outcome.pending);
  throw new Error(outcome.error);
}

export async function sendPreparedTrade(
  owner: string,
  id: string,
  signed: Uint8Array,
  /** A connection, or one chosen by the order's stored cluster (`/trade/send`, the only route that sends devnet). */
  connection: Connection | ((cluster: TradeCluster) => Promise<Connection>),
  access?: TradeAccess,
): Promise<TradeReceipt> {
  const order = await loadOrder<Order, Outcome>('trade', id);
  if (!order || order.owner !== owner)
    throw new Error('Prepared trade unavailable; request a fresh quote and sign again');
  assertTradeAccess(order.body.predictionVenue, access);
  const cluster = order.body.cluster ?? 'mainnet-beta';
  if (typeof connection !== 'function' && cluster !== 'mainnet-beta')
    throw new Error('Devnet trades are sent through /trade/send only');
  const conn = typeof connection === 'function' ? await connection(cluster) : connection;
  const signature = signedTradeSignature(signed, order.body.prepared);
  if (order.outcome) return answer(order.outcome);
  // One copy claims the order and broadcasts it; a retry anywhere else waits for its outcome, so it cannot send twice.
  if (!(await claimOrder(id, { signature }))) {
    const outcome = await awaitOutcome<Outcome>('trade', id, CLAIM_WAIT_MS);
    if (outcome) return answer(outcome);
    // The claiming copy never reported back (it may have stopped). The bytes may have landed: reconcile, never resend.
    throw new TradePendingError(signature);
  }
  let outcome: Outcome;
  try {
    outcome = { receipt: await sendTrade({ conn, signed, prepared: order.body.prepared }) };
  } catch (e) {
    outcome =
      e instanceof TradePendingError
        ? { error: e.message, pending: e.signature }
        : { error: e instanceof Error ? e.message : 'Trade could not be completed' };
  }
  await settleOrder(id, outcome, TTL_MS).catch((e) =>
    log.warn(`[orders] could not record the outcome of ${id}: ${e instanceof Error ? e.message : e}`),
  );
  if ('receipt' in outcome && order.body.fill) {
    /*
     * Booked in the trade history once, after the chain confirmed it. Not awaited: reading the executed price back can
     * take a few seconds on a busy RPC, and the person's receipt must not wait on the history row.
     */
    const { receipt } = outcome;
    void recordFill(owner, order.body.fill, receipt, conn).catch((e) =>
      log.warn(`[fills] could not book ${receipt.signature}: ${e instanceof Error ? e.message : e}`),
    );
  }
  return answer(outcome);
}

export async function recordedTrade(owner: string, signature: string): Promise<TradeReceipt | undefined> {
  const outcome = await outcomeBySignature<Outcome>(owner, signature);
  return outcome && 'receipt' in outcome ? outcome.receipt : undefined;
}
