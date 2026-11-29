import { Connection, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { prepareTrade, SENDER_TIP_ACCOUNT } from './pipeline.js';
import { quoteJupiter, prepareJupiterTrade } from './jupiter.js';
import { confirmTrade } from './sender.js';

// Read-only mainnet RPC and unsigned simulation. This file never calls a sender or reads a private key.
const conn = new Connection(process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com', 'confirmed');
const live = process.env.LIVE === '1';
const hasJupiter = !!process.env.JUPITER_API_KEY;
const taker = process.env.XORR_TEST_WALLET;
describe.skipIf(!live)('shared execution core against real mainnet', () => {
  beforeAll(async () => {
    expect((await conn.getGenesisHash()).startsWith('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')).toBe(true);
  });
  it('builds and simulates unsigned bytes with real compute and recent fee readings', async () => {
    const { blockhash } = await conn.getLatestBlockhash('confirmed');
    // A public Sender tip account; zero SOL to itself. sigVerify:false means no key is needed.
    const transaction = new VersionedTransaction(new TransactionMessage({ payerKey: SENDER_TIP_ACCOUNT,
      recentBlockhash: blockhash, instructions: [SystemProgram.transfer({
        fromPubkey: SENDER_TIP_ACCOUNT, toPubkey: SENDER_TIP_ACCOUNT, lamports: 0,
      })] }).compileToV0Message());
    const result = await prepareTrade({ transaction, conn, mainnet: true });
    expect(result.computeUnits).toBeGreaterThan(0);
    expect(result.simulatedUnits).toBeGreaterThan(0);
    expect(result.priorityFeeLamports).toBeGreaterThan(0);
    expect(result.fee.display).toBe('0% fee');
    expect(VersionedTransaction.deserialize(Buffer.from(result.transaction, 'base64')).signatures.every((s) => s.every((b) => b === 0))).toBe(true);
  }, 45_000);

  it('confirms a real existing mainnet signature without sending a transaction', async () => {
    const signatures = await conn.getSignaturesForAddress(SENDER_TIP_ACCOUNT, { limit: 50 }, 'confirmed');
    const signature = signatures.find((s) => !s.err);
    expect(signature).toBeDefined();
    const { lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    const result = await confirmTrade(conn, signature!.signature, lastValidBlockHeight, 15_000);
    expect(result.err).toBeNull();
    expect(result.slot).toBeGreaterThan(0);
  }, 25_000);

  it.skipIf(!hasJupiter)('quotes real USDC → NVDAx via Swap V2 (Setup required: JUPITER_API_KEY)', async () => {
    const order = await quoteJupiter({ inputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      outputMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', amount: '10000000', slippageBps: 50 });
    expect(BigInt(order.outAmount)).toBeGreaterThan(0n);
    expect(order.fee.display).toMatch(/% fee$/);
  }, 30_000);

  it.skipIf(!hasJupiter || !taker)('simulates a real unsigned xStock sale (Setup required: JUPITER_API_KEY, XORR_TEST_WALLET)', async () => {
    const order = await quoteJupiter({ inputMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
      outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', amount: '1000000', slippageBps: 50 });
    const prepared = await prepareJupiterTrade({ quote: order, conn, taker: new PublicKey(taker!), mainnet: true, legacy: true });
    expect(prepared.computeUnits).toBeGreaterThan(0);
    expect(prepared.fee.bps).toBe(order.fee.bps);
  }, 60_000);
});
