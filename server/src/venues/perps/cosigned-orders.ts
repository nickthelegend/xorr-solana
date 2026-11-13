/**
 * Venue co-signed Solana transactions: the wallet signs the exact bytes the venue built, then
 * the venue's own fixed endpoint adds its signature and broadcasts. Used where the venue
 * documents no other route:
 *
 * - Jupiter Perps `/v2` order transactions name a Jupiter keeper as an extra signer and are
 *   sent through `POST /v2/transaction/execute` (jup-ag/cli `PerpsCommand.signAndExecute`).
 * - Phoenix trader registration names the Phoenix onboarder as a signer and is sent through
 *   `POST /v1/exchange/send-register-ixs` (docs.phoenix.trade/sdk/register).
 *
 * The bytes are simulated on mainnet with sigVerify:false before review. The server holds no
 * key, accepts no client-chosen destination, checks the wallet signature against the stored
 * message, and submits at most once. Tests never call `submitCosigned`.
 */
import { VersionedTransaction, type Connection } from '@solana/web3.js';
import { feeLine } from '../../trade/fees.js';
import { claimOrder, insertOrder, loadOrder, settleOrder } from '../../trade/prepared-store.js';
import { verifyMessage } from './message-orders.js';

export const COSIGN_ENDPOINTS = {
  jupperps: 'https://perps-api.jup.ag/v2/transaction/execute',
  phoenix: 'https://perp-api.phoenix.trade/v1/exchange/send-register-ixs',
} as const;
export type CosignVenue = keyof typeof COSIGN_ENDPOINTS;

export type CosignedCandidate = {
  signing: 'cosigned';
  venue: CosignVenue;
  signWith: string;
  /** Unsigned, exactly as the venue built it; the wallet must sign these bytes unchanged. */
  transaction: string;
  coSigners: string[];
  /** Fields the venue endpoint needs beside the signed transaction. */
  submit: Record<string, string | number>;
  expiresAt: number;
  computeUnits: number;
  simulation: { sigVerify: false; ok: true; unitsConsumed: number };
  quote?: unknown;
  action: string;
};
type Result = {
  status: 'submitted' | 'unknown' | 'rejected';
  venue: string;
  signature: string | null;
  fee: ReturnType<typeof feeLine>;
  message: string;
};
const KEEP_MS = 24 * 3600_000;
const REVIEW_MS = 45_000;

/**
 * Checks the transaction names `owner` as fee payer and first signer, carries no wallet
 * signature yet, and passes mainnet simulation as built. Returns the co-signers (everyone else).
 */
export async function simulateCosigned(
  base64: string,
  owner: string,
  conn: Connection,
  allowedPrograms: ReadonlySet<string>,
) {
  const tx = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
  const keys = tx.message.staticAccountKeys,
    signers = tx.message.header.numRequiredSignatures;
  if (keys[0]?.toBase58() !== owner || signers < 1)
    throw new Error('Venue transaction must name the wallet as fee payer');
  // The venue may pre-sign its own slots; the wallet's (first) slot must still be empty.
  if (tx.signatures[0]?.some((b) => b !== 0))
    throw new Error('Venue transaction must arrive without the wallet signature');
  for (const ix of tx.message.compiledInstructions)
    if (!allowedPrograms.has(keys[ix.programIdIndex]?.toBase58() ?? ''))
      throw new Error('unexpected program in venue transaction');
  const sim = await conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
  if (sim.value.err) throw new Error(`Trade simulation failed: ${JSON.stringify(sim.value.err)}`);
  const units = sim.value.unitsConsumed ?? 0;
  if (!(units > 0)) throw new Error('Simulation did not report valid compute units');
  return {
    coSigners: keys.slice(1, signers).map((k) => k.toBase58()),
    unitsConsumed: units,
  };
}

export async function registerCosigned(candidate: Omit<CosignedCandidate, 'expiresAt'>) {
  if (!(candidate.venue in COSIGN_ENDPOINTS)) throw new Error('invalid co-signed destination');
  const body: CosignedCandidate = { ...candidate, expiresAt: Date.now() + REVIEW_MS };
  const tradeId = await insertOrder(
    'cosigned',
    candidate.signWith,
    body,
    KEEP_MS,
    10_000,
    'Venue review capacity reached; retry later',
  );
  return {
    tradeId,
    signing: 'cosigned' as const,
    venue: body.venue,
    action: body.action,
    transaction: body.transaction,
    signWith: body.signWith,
    coSigners: body.coSigners,
    expiresAt: body.expiresAt,
    computeUnits: body.computeUnits,
    simulation: body.simulation,
    quote: body.quote ?? null,
    send: { method: 'POST', path: '/trade/cosigned/send', body: { tradeId } },
    fee: feeLine(0, '0', null, 'not_applied'),
    message:
      'Sign this transaction unchanged. The venue adds its own signature and broadcasts it; a broadcast is not a fill.',
  };
}

async function stored(owner: string, tradeId: string) {
  const s = await loadOrder<CosignedCandidate, Result>('cosigned', tradeId);
  if (!s || s.body.signWith !== owner)
    throw new Error(
      'Setup required: FRESH_VENUE_REVIEW (or inspect venue history for an earlier submission)',
    );
  return s;
}
export async function cosignedStatus(owner: string, tradeId: string) {
  const s = await stored(owner, tradeId);
  return (
    s.outcome ?? {
      status: s.claimed ? 'unknown' : 'reviewed',
      venue: s.body.venue,
      message: s.claimed
        ? 'Inspect the venue before trying again.'
        : 'No submission started for this review. Review again to trade.',
    }
  );
}

/** The wallet-signed transaction must be the stored message, signed by the owner, unchanged. */
export function checkSigned(candidate: CosignedCandidate, signedBase64: string) {
  const unsigned = VersionedTransaction.deserialize(Buffer.from(candidate.transaction, 'base64'));
  const signed = VersionedTransaction.deserialize(Buffer.from(signedBase64, 'base64'));
  const message = Buffer.from(unsigned.message.serialize());
  if (!message.equals(Buffer.from(signed.message.serialize())))
    throw new Error('signed transaction differs from the reviewed venue transaction');
  const signature = signed.signatures[0];
  if (!signature || !verifyMessage(candidate.signWith, message, signature))
    throw new Error('invalid wallet transaction signature');
  return Buffer.from(signed.serialize()).toString('base64');
}

export async function submitCosigned(owner: string, tradeId: string, signedBase64: string) {
  const s = await stored(owner, tradeId),
    c = s.body;
  const transaction = checkSigned(c, signedBase64);
  if (s.outcome) return s.outcome;
  if (s.claimed) throw new Error('Submission already started; inspect the venue first');
  if (Date.now() >= c.expiresAt) throw new Error('Venue review expired; review again');
  const base = { venue: c.venue, signature: null, fee: feeLine(0, '0', null, 'not_applied') };
  let result: Result = {
    ...base,
    status: 'unknown',
    message: 'Submission outcome unknown. Inspect the venue before trading again.',
  };
  if (!(await claimOrder(tradeId, { outcome: result }))) {
    const again = await loadOrder<CosignedCandidate, Result>('cosigned', tradeId);
    if (again?.outcome) return again.outcome;
    throw new Error('Submission already started; inspect the venue first');
  }
  const body =
    c.venue === 'jupperps'
      ? { action: c.action, serializedTxBase64: transaction }
      : { ...c.submit, transaction };
  try {
    const response = await fetch(COSIGN_ENDPOINTS[c.venue], {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500)
        result = {
          ...base,
          status: 'rejected',
          message: `Venue rejected the transaction (HTTP ${response.status}); review again.`,
        };
    } else {
      const answer = (await response.json()) as { txid?: string; signature?: string };
      const sig = answer.txid ?? answer.signature ?? null;
      result = {
        ...base,
        status: 'submitted',
        signature: typeof sig === 'string' ? sig : null,
        message:
          'The venue co-signed and broadcast the transaction. Check its status; a broadcast is not a fill.',
      };
    }
  } catch {
    /* Ambiguous: never retried, no upstream body exposed. */
  }
  await settleOrder(tradeId, result, KEEP_MS).catch(() => undefined);
  return result;
}
