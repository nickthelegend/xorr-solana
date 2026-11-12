/**
 * Prepared orders across API copies — against a real Postgres and the local Solana validator.
 *
 * Two replicas behind a proxy without sticky sessions: the quote lands on one copy and the send on the other. Each copy
 * is its own module instance here (`vi.resetModules()` between two dynamic imports), with its own pool and whatever
 * module state it keeps, so anything a prepared order keeps in process memory is invisible to the second one — exactly
 * as it is to a second process. Nothing is mocked: the transaction is signed and confirmed on the validator at
 * 127.0.0.1:8899, and the venue message is signed with a real Ed25519 key.
 *
 *   cd server && DATABASE_URL=postgres://$USER@localhost:5432/xorr_v2_local XORR_CHAIN=solana-localnet \
 *     XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run src/trade/prepared-orders.live.test.ts
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import bs58 from 'bs58';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { feeLine } from './fees.js';
import type { PreparedTrade } from './pipeline.js';
import type { MessageCandidate } from '../venues/perps/public-api.js';

type Orders = typeof import('./orders.js');
type Messages = typeof import('../venues/perps/message-orders.js');
type Db = typeof import('../db/index.js');
type Copy = { orders: Orders; messages: Messages; db: Db };

/** One API copy: fresh module instances of the order stores and their own database pool. */
async function apiCopy(): Promise<Copy> {
  vi.resetModules();
  return {
    orders: await import('./orders.js'),
    messages: await import('../venues/perps/message-orders.js'),
    db: await import('../db/index.js'),
  };
}

const conn = new Connection('http://127.0.0.1:8899', 'confirmed');
let a: Copy;
let b: Copy;
const payer = Keypair.generate();
const owner = payer.publicKey.toBase58();
const made: string[] = [];

/** A real transfer the payer signs: 1 lamport to a fresh account, so every prepared order has its own signature. */
async function prepare(): Promise<{ prepared: PreparedTrade; transaction: VersionedTransaction }> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const transaction = new VersionedTransaction(
    new TransactionMessage({
      payerKey: payer.publicKey,
      recentBlockhash: blockhash,
      instructions: [
        SystemProgram.transfer({
          fromPubkey: payer.publicKey,
          toPubkey: Keypair.generate().publicKey,
          lamports: 0.001 * LAMPORTS_PER_SOL,
        }),
      ],
    }).compileToV0Message(),
  );
  const prepared: PreparedTrade = {
    transaction: Buffer.from(transaction.serialize()).toString('base64'),
    blockhash,
    lastValidBlockHeight,
    fee: feeLine(),
    computeUnits: 1_000,
    simulatedUnits: 150,
    microLamports: 0,
    priorityFeeLamports: 0,
    tipLamports: 0,
    transport: 'rpc',
  };
  transaction.sign([payer]);
  return { prepared, transaction };
}

beforeAll(async () => {
  a = await apiCopy();
  b = await apiCopy();
  const airdrop = await conn.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
  const latest = await conn.getLatestBlockhash('confirmed');
  await conn.confirmTransaction({ signature: airdrop, ...latest }, 'confirmed');
}, 60_000);

afterAll(async () => {
  if (made.length) await a.db.query('DELETE FROM prepared_orders WHERE id = ANY($1::uuid[])', [made]).catch(() => undefined);
  await a.db.pool.end();
  await b.db.pool.end();
});

describe('a prepared trade is not tied to the API copy that quoted it', () => {
  it('runs as two separate module instances', () => {
    expect(a.orders).not.toBe(b.orders);
    expect(a.messages).not.toBe(b.messages);
    expect(a.db.pool).not.toBe(b.db.pool);
  });

  it('is prepared on one copy, sent through the other, and confirmed on chain once', async () => {
    const { prepared, transaction } = await prepare();
    const id = await a.orders.registerTrade(owner, prepared);
    made.push(id);
    const receipt = await b.orders.sendPreparedTrade(owner, id, transaction.serialize(), conn);
    expect(receipt.signature).toBe(bs58.encode(transaction.signatures[0]!));
    const status = await conn.getSignatureStatus(receipt.signature);
    expect(['confirmed', 'finalized']).toContain(status.value?.confirmationStatus);

    // A retry on the first copy answers with the same receipt instead of broadcasting again.
    const retry = await a.orders.sendPreparedTrade(owner, id, transaction.serialize(), conn);
    expect(retry).toEqual(receipt);
    // Either copy can read the receipt back by its signature, for the owner only.
    expect(await a.orders.recordedTrade(owner, receipt.signature)).toEqual(receipt);
    expect(await b.orders.recordedTrade(Keypair.generate().publicKey.toBase58(), receipt.signature)).toBeUndefined();
  }, 90_000);

  it('is claimed by exactly one copy when both are sent the same order at once', async () => {
    const { prepared, transaction } = await prepare();
    const id = await b.orders.registerTrade(owner, prepared);
    made.push(id);
    const [first, second] = await Promise.all([
      a.orders.sendPreparedTrade(owner, id, transaction.serialize(), conn),
      b.orders.sendPreparedTrade(owner, id, transaction.serialize(), conn),
    ]);
    expect(first.signature).toBe(second.signature);
    expect(first.sentAt).toBe(second.sentAt);
    const rows = await a.db.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM prepared_orders WHERE id = $1 AND claimed_at IS NOT NULL',
      [id],
    );
    expect(rows[0]?.n).toBe('1');
  }, 90_000);

  it('stays bound to the wallet that prepared it', async () => {
    const { prepared, transaction } = await prepare();
    const id = await a.orders.registerTrade(owner, prepared);
    made.push(id);
    await expect(
      b.orders.sendPreparedTrade(Keypair.generate().publicKey.toBase58(), id, transaction.serialize(), conn),
    ).rejects.toThrow('Prepared trade unavailable');
  });

  it('binds this two-signer handle to the wallet that prepared it', async () => {
    // Moved from core.test.ts when the handle moved into Postgres: the same two-signer transfer and the same refusal.
    const first = Keypair.generate();
    const second = Keypair.generate();
    const blockhash = Keypair.generate().publicKey.toBase58();
    const transaction = new VersionedTransaction(new TransactionMessage({ payerKey: first.publicKey, recentBlockhash: blockhash,
      instructions: [SystemProgram.transfer({ fromPubkey: second.publicKey, toPubkey: first.publicKey, lamports: 0 })],
    }).compileToV0Message());
    const prepared: PreparedTrade = { transaction: Buffer.from(transaction.serialize()).toString('base64'),
      blockhash, lastValidBlockHeight: 1, fee: feeLine(), computeUnits: 1, simulatedUnits: 1,
      microLamports: 0, priorityFeeLamports: 0, tipLamports: 0, transport: 'rpc' };
    transaction.sign([first, second]);
    const id = await a.orders.registerTrade(first.publicKey.toBase58(), prepared);
    made.push(id);
    await expect(b.orders.sendPreparedTrade(second.publicKey.toBase58(), id, transaction.serialize(), conn))
      .rejects.toThrow('Prepared trade unavailable');
  });

  it('expires, and an expired order is refused and then cleaned up', async () => {
    const { prepared, transaction } = await prepare();
    const id = await a.orders.registerTrade(owner, prepared);
    made.push(id);
    await a.db.query(`UPDATE prepared_orders SET expires_at = now() - interval '1 second' WHERE id = $1`, [id]);
    await expect(b.orders.sendPreparedTrade(owner, id, transaction.serialize(), conn)).rejects.toThrow(
      'Prepared trade unavailable',
    );
    await b.orders.pruneExpiredOrders();
    expect(await a.db.query('SELECT 1 FROM prepared_orders WHERE id = $1', [id])).toHaveLength(0);
  });
});

describe('a reviewed venue message is not tied to the API copy that built it', () => {
  // A real Ed25519 key: the raw public key is the last 32 bytes of its SPKI encoding.
  const keys = generateKeyPairSync('ed25519');
  const signer = bs58.encode(keys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const candidate = (expiresAt: number): MessageCandidate => ({
    signing: 'message',
    venue: 'pacifica',
    signWith: signer,
    message: Buffer.from(`xorr-test-${randomUUID()}`).toString('base64'),
    endpoint: 'https://api.pacifica.fi/api/v1/orders/create_market',
    payload: { symbol: 'SOL', amount: '0.61', side: 'bid' },
    quote: null,
    expiresAt,
    clientOrderId: randomUUID(),
    simulation: 'unavailable',
  });
  const signed = (c: MessageCandidate) => bs58.encode(sign(null, Buffer.from(c.message, 'base64'), keys.privateKey));

  it('is reviewed on one copy and read back on the other', async () => {
    const c = candidate(Date.now() + 60_000);
    const review = await a.messages.registerMessage(c);
    made.push(review.tradeId);
    expect(await b.messages.messageStatus(signer, review.tradeId)).toMatchObject({
      status: 'reviewed',
      venue: 'pacifica',
      clientOrderId: c.clientOrderId,
    });
    await expect(b.messages.messageStatus(owner, review.tradeId)).rejects.toThrow('FRESH_VENUE_REVIEW');
  });

  it('binds a stored review to its wallet and signature', async () => {
    // Moved from venues/perps/routing-safety.test.ts when reviews moved into Postgres: the same checks, in order.
    const review = await a.messages.registerMessage({ ...candidate(Date.now() + 30_000), signWith: owner, payload: {} });
    made.push(review.tradeId);
    await expect(b.messages.messageStatus(PublicKey.default.toBase58(), review.tradeId)).rejects.toThrow('FRESH_VENUE_REVIEW');
    await expect(b.messages.submitMessage(owner, review.tradeId, bs58.encode(new Uint8Array(64)))).rejects.toThrow('signature');
    expect((await a.messages.messageStatus(owner, review.tradeId)).status).toBe('reviewed');
  });

  it('checks the signature and the review expiry on the other copy before any venue request', async () => {
    const c = candidate(Date.now() - 1_000);
    const review = await a.messages.registerMessage(c);
    made.push(review.tradeId);
    await expect(b.messages.submitMessage(signer, review.tradeId, bs58.encode(new Uint8Array(64)))).rejects.toThrow(
      'invalid wallet message signature',
    );
    await expect(b.messages.submitMessage(signer, review.tradeId, signed(c))).rejects.toThrow('Venue review expired');
    expect((await a.messages.messageStatus(signer, review.tradeId)).status).toBe('reviewed');
  });
});
