import { createPublicKey, verify } from 'node:crypto';
import bs58 from 'bs58';
import { SendTransactionError, VersionedTransaction, type Connection } from '@solana/web3.js';
import type { PreparedTrade } from './pipeline.js';

export type TradeReceipt = Omit<PreparedTrade, 'transaction' | 'blockhash' | 'lastValidBlockHeight'> & {
  signature: string; slot: number; sentAt: string; landedAt: string; timeToLandedMs: number;
};

/** A send may have reached a validator. Callers must reconcile this signature; never rebuild/retry the order. */
export class TradePendingError extends Error {
  constructor(readonly signature: string) {
    super(`Trade confirmation pending for ${signature}; check this signature before retrying`);
    this.name = 'TradePendingError';
  }
}

export function signedTradeSignature(raw: Uint8Array, prepared: PreparedTrade): string {
  const signed = VersionedTransaction.deserialize(raw);
  const expected = VersionedTransaction.deserialize(Buffer.from(prepared.transaction, 'base64'));
  const message = signed.message.serialize();
  if (!Buffer.from(message).equals(Buffer.from(expected.message.serialize())) || signed.message.recentBlockhash !== prepared.blockhash) {
    throw new Error('Wallet signed a different trade; prepare and sign again');
  }
  const keys = signed.message.staticAccountKeys.slice(0, signed.message.header.numRequiredSignatures);
  if (signed.signatures.length !== keys.length || !keys.every((key, i) => verify(null, message, createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key.toBuffer()]), format: 'der', type: 'spki',
  }), signed.signatures[i]!))) throw new Error('Trade requires valid wallet signatures');
  return bs58.encode(signed.signatures[0]!);
}

/** Websocket first, with status recovery if the notification was missed. Always removes its listener/timer. */
export async function confirmTrade(conn: Connection, signature: string, lastValidBlockHeight: number,
  timeoutMs = 60_000): Promise<{ slot: number; err: unknown }> {
  let listener: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const started = performance.now();
  try {
    return await new Promise((resolve, reject) => {
      listener = conn.onSignature(signature, (result, context) => resolve({ slot: context.slot, err: result.err }), 'confirmed');
      const poll = async () => {
        try {
          const status = await conn.getSignatureStatus(signature, { searchTransactionHistory: true });
          if (stopped) return;
          if (status.value && (status.value.confirmationStatus === 'confirmed' || status.value.confirmationStatus === 'finalized')) {
            resolve({ slot: status.value.slot, err: status.value.err }); return;
          }
          // A processed transaction can still confirm after its blockhash expires.
          if (!status.value && await conn.getBlockHeight('confirmed') > lastValidBlockHeight) {
            reject(new TradePendingError(signature)); return;
          }
        } catch { /* Websocket may still deliver while HTTP is temporarily unavailable. */ }
        if (stopped) return;
        if (performance.now() - started >= timeoutMs) { reject(new TradePendingError(signature)); return; }
        timer = setTimeout(poll, 1_000);
      };
      // An independent deadline also bounds a hung HTTP request.
      timer = setTimeout(poll, 0);
      deadline = setTimeout(() => reject(new TradePendingError(signature)), timeoutMs);
      deadline.unref();
    });
  } finally {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (deadline) clearTimeout(deadline);
    if (listener !== undefined) await conn.removeSignatureListener(listener).catch(() => undefined);
  }
}

/** Only broadcasts bytes the wallet has already signed. RPC fallback reuses the EXACT same signature. */
export async function sendTrade(params: { conn: Connection; signed: Uint8Array; prepared: PreparedTrade }): Promise<TradeReceipt> {
  const { conn, signed, prepared } = params;
  const signature = signedTradeSignature(signed, prepared);
  const sentAt = new Date().toISOString();
  const started = performance.now();
  let transport = prepared.transport;
  try {
    if (transport === 'helius-sender') {
      const key = process.env.HELIUS_API_KEY;
      if (!key) throw new Error('Setup required: HELIUS_API_KEY');
      const url = new URL('https://sender.helius-rpc.com/fast');
      url.searchParams.set('swqos_only', 'true');
      url.searchParams.set('api-key', key);
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5_000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction',
          params: [Buffer.from(signed).toString('base64'), { encoding: 'base64', skipPreflight: true, maxRetries: 0 }] }),
      });
      if (!response.ok) throw new Error('Sender unavailable');
      const body = await response.json() as { result?: string };
      if (body.result !== signature) throw new Error('Sender did not acknowledge the signed transaction');
    } else {
      const got = await conn.sendRawTransaction(signed, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 });
      if (got !== signature) throw new Error('RPC did not acknowledge the signed transaction');
    }
  } catch (error) {
    if (transport === 'rpc' && error instanceof SendTransactionError) {
      // This node explicitly rejected preflight, before accepting a send. Preserve the existing refund path.
      throw new Error('Trade failed RPC preflight before broadcast');
    }
    // Neither network nor provider error text escapes: RPC URLs can carry credentials.
    if (transport === 'helius-sender') {
      transport = 'rpc';
      await conn.sendRawTransaction(signed, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 }).catch(() => undefined);
    }
  }
  const landed = await confirmTrade(conn, signature, prepared.lastValidBlockHeight).catch(() => {
    throw new TradePendingError(signature);
  });
  if (landed.err) throw new Error(`Trade reverted on chain: ${JSON.stringify(landed.err)}`);
  const { transaction: _transaction, blockhash: _blockhash, lastValidBlockHeight: _height, ...details } = prepared;
  return { ...details, transport, signature, slot: landed.slot, sentAt, landedAt: new Date().toISOString(),
    timeToLandedMs: Math.max(0, Math.round(performance.now() - started)) };
}
