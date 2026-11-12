import { randomUUID } from 'node:crypto';
import { VersionedTransaction, type Connection } from '@solana/web3.js';
import { assertTradeAccess, type TradeAccess } from './access.js';
import type { PreparedTrade } from './pipeline.js';
import { sendTrade, signedTradeSignature, type TradeReceipt } from './sender.js';
import { recordFill, type FillOrder } from './fills.js';
import { log } from '../http/request-id.js';

type Order = {
  predictionVenue?: 'jupiter';
  owner: string;
  prepared: PreparedTrade;
  /** What the person asked for, booked in their trade history when the chain confirms it. */
  fill?: FillOrder;
  expires: number;
  sending?: Promise<TradeReceipt>;
  receipt?: TradeReceipt;
};
const orders = new Map<string, Order>();
const TTL_MS = 10 * 60_000;

function prune() {
  const now = Date.now();
  for (const [id, order] of orders) if (order.expires < now) orders.delete(id);
}

/** An ephemeral handle to the exact simulated bytes, bound to the authenticated wallet. */
export function registerTrade(
  owner: string,
  prepared: PreparedTrade,
  predictionVenue?: 'jupiter',
  fill?: FillOrder,
): string {
  prune();
  if (orders.size >= 1_000) throw new Error('Too many prepared trades; try again shortly');
  const transaction = VersionedTransaction.deserialize(Buffer.from(prepared.transaction, 'base64'));
  if (transaction.message.staticAccountKeys[0]?.toBase58() !== owner)
    throw new Error('Trade payer does not match wallet');
  const id = randomUUID();
  orders.set(id, {
    predictionVenue,
    owner,
    prepared: structuredClone(prepared),
    fill,
    expires: Date.now() + TTL_MS,
  });
  return id;
}

export async function sendPreparedTrade(
  owner: string,
  id: string,
  signed: Uint8Array,
  conn: Connection,
  access?: TradeAccess,
): Promise<TradeReceipt> {
  prune();
  const order = orders.get(id);
  if (!order || order.owner !== owner)
    throw new Error('Prepared trade unavailable; request a fresh quote and sign again');
  assertTradeAccess(order.predictionVenue, access);
  signedTradeSignature(signed, order.prepared);
  // Retain the promise even on uncertain confirmation: request retries cannot create a second order.
  order.sending ??= sendTrade({ conn, signed, prepared: order.prepared }).then((receipt) => {
    order.receipt = receipt;
    /*
     * Booked in the trade history once, after the chain confirmed it. Not awaited: reading the executed price back can
     * take a few seconds on a busy RPC, and the person's receipt must not wait on the history row.
     */
    if (order.fill) {
      void recordFill(owner, order.fill, receipt, conn).catch((e) =>
        log.warn(`[fills] could not book ${receipt.signature}: ${e instanceof Error ? e.message : e}`),
      );
    }
    return receipt;
  });
  return order.sending;
}

export function recordedTrade(owner: string, signature: string): TradeReceipt | undefined {
  prune();
  for (const order of orders.values()) {
    if (order.owner === owner && order.receipt?.signature === signature) return order.receipt;
  }
  return undefined;
}
