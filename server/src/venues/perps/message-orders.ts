/** User-signed venue messages. No delegate keys, API keys, arbitrary destinations or auto-retry. */
import { createPublicKey, verify } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { feeLine } from '../../trade/fees.js';
import { claimOrder, insertOrder, loadOrder, settleOrder } from '../../trade/prepared-store.js';
import type { MessageCandidate } from './public-api.js';
const endpoints: Record<string, readonly string[]> = {
  pacifica: [
    'https://api.pacifica.fi/api/v1/orders/create_market',
    'https://api.pacifica.fi/api/v1/positions/tpsl',
  ],
  bullet: ['https://tradingapi.bullet.xyz/tx/submit'],
  bulk: ['https://mainnet-api1.bulk.trade/api/v1/order'],
};
type Result = {
  status: 'submitted' | 'unknown' | 'rejected';
  venue: string;
  clientOrderId: string;
  orderId: string | null;
  fee: ReturnType<typeof feeLine>;
  message: string;
};
/** Kept a day, so the status of a submission stays readable; the review itself expires at `candidate.expiresAt`. */
const KEEP_MS = 24 * 3600_000;
/*
 * Stored in Postgres (`prepared_orders`), not in this process: the signed message may reach another API copy. The row's
 * claim is "submission started" and its outcome is the venue's answer, both shared by every copy.
 */
export async function registerMessage(candidate: MessageCandidate) {
  if (!endpoints[candidate.venue]?.includes(candidate.endpoint))
    throw new Error('invalid message destination');
  const tradeId = await insertOrder(
    'message',
    candidate.signWith,
    candidate,
    KEEP_MS,
    10_000,
    'Venue review capacity reached; retry later',
  );
  return {
    tradeId,
    signing: 'message' as const,
    messageToSign: candidate.message,
    signWith: candidate.signWith,
    venue: candidate.venue,
    quote: candidate.quote,
    expiresAt: candidate.expiresAt,
    simulation: 'unavailable' as const,
    fee: feeLine(0, '0', null, 'not_applied'),
    priorityFeeLamports: 0,
    tipLamports: 0,
    message:
      'This venue accepts a wallet-signed message. Solana transaction simulation is unavailable. Submission is not a fill; check venue positions and order history.',
  };
}
async function stored(owner: string, tradeId: string) {
  const s = await loadOrder<MessageCandidate, Result>('message', tradeId);
  if (!s || s.body.signWith !== owner)
    throw new Error(
      'Setup required: FRESH_VENUE_REVIEW (or inspect venue order history for an earlier submission)',
    );
  return s;
}
export async function messageStatus(owner: string, tradeId: string) {
  const s = await stored(owner, tradeId);
  return (
    s.outcome ?? {
      status: s.claimed ? 'unknown' : 'reviewed',
      venue: s.body.venue,
      clientOrderId: s.body.clientOrderId,
      message: s.claimed
        ? 'Inspect venue order history before placing another order.'
        : 'No submission started for this review. Review again to trade.',
    }
  );
}
export function verifyMessage(owner: string, message: Uint8Array, signature: Uint8Array) {
  if (signature.length !== 64) return false;
  const key = createPublicKey({
    key: Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      new PublicKey(owner).toBuffer(),
    ]),
    type: 'spki',
    format: 'der',
  });
  return verify(null, message, key, signature);
}
export async function submitMessage(
  owner: string,
  tradeId: string,
  signature: string,
): Promise<Result> {
  const s = await stored(owner, tradeId),
    c = s.body;
  const bytes = bs58.decode(signature);
  if (!verifyMessage(owner, Buffer.from(c.message, 'base64'), bytes))
    throw new Error('invalid wallet message signature');
  if (s.outcome) return s.outcome;
  if (s.claimed) throw new Error('Message submission already started; inspect venue order history');
  if (Date.now() >= c.expiresAt) throw new Error('Venue review expired; review again');
  let body: Record<string, unknown>;
  if (c.venue === 'bullet') {
    body = {
      body: Buffer.concat([
        Buffer.from([0]),
        Buffer.from(bytes),
        new PublicKey(owner).toBuffer(),
        Buffer.from(String(c.payload.unsigned), 'base64'),
      ]).toString('base64'),
    };
  } else body = { ...c.payload, signature };
  const base = {
    venue: c.venue,
    clientOrderId: c.clientOrderId,
    orderId: null,
    fee: feeLine(0, '0', null, 'not_applied'),
  };
  let result: Result = {
    ...base,
    status: 'unknown',
    message: 'Submission outcome unknown. Inspect venue order history before trading again.',
  };
  // Claimed BEFORE IO, with the ambiguous outcome, on every copy at once. Lost responses never resend the same intent.
  if (!(await claimOrder(tradeId, { outcome: result }))) {
    const again = await loadOrder<MessageCandidate, Result>('message', tradeId);
    if (again?.outcome) return again.outcome;
    throw new Error('Message submission already started; inspect venue order history');
  }
  try {
    const response = await fetch(c.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      // 5xx may follow acceptance by the sequencer; retain ambiguous status.
      if (response.status >= 400 && response.status < 500)
        result = {
          ...base,
          status: 'rejected',
          message: `Venue rejected the request (HTTP ${response.status}); review the venue account.`,
        };
    } else {
      const answer = (await response.json()) as {
        success?: boolean;
        error?: unknown;
        id?: string;
        order_id?: number;
        data?: { order_id?: number };
        status?: string;
      };
      if (answer.success === false || answer.error || answer.status === 'error') {
        result = {
          ...base,
          status: 'rejected',
          message: 'Venue rejected the order. Inspect venue account and review again.',
        };
      } else {
        result = {
          ...base,
          status: 'submitted',
          orderId: String(answer.id ?? answer.order_id ?? answer.data?.order_id ?? c.clientOrderId),
          message:
            'Submitted to venue; this is not a confirmed fill. Inspect live positions and venue order history.',
        };
      }
    }
  } catch {
    /* Preserve ambiguous outcome, never retry. No upstream body/URL is exposed. */
  }
  // If this write fails the row keeps the ambiguous outcome written with the claim, which is the safe one to show.
  await settleOrder(tradeId, result, KEEP_MS).catch(() => undefined);
  return result;
}
