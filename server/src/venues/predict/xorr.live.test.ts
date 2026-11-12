/** Read-only on real devnet/mainnet/Pyth. Never imports the keeper's signer or funding code. */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  PublicKey,
  ComputeBudgetProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { connectionFor, guard, PROGRAM, MINT } from '../../../keeper/guards.mjs';
import { FEEDS, feedInfo, fetchPrice, parseHermes } from '../../../keeper/pyth.mjs';
import { scanMarketHistory, parseMarketTransaction } from '../../../keeper/stats.mjs';
import * as xorr from './xorr.js';
import { predictRoutes } from '../../routes/predict.js';
import { publicCreator } from '../../../keeper/paths.mjs';
import {
  TEMPLATES,
  marketIdFor,
  nextEnd,
  questionFor,
  strikeFor,
  depositAmount,
} from '../../../keeper/markets.mjs';
import { classifyOutcome } from '../../../keeper/settlement.mjs';
const { PmAmmClient } = createRequire(import.meta.url)(
  '@pm-amm/sdk',
) as typeof import('@pm-amm/sdk');
describe.skipIf(process.env.LIVE !== '1')(
  'XORR keeper, real public-chain and oracle evidence only',
  () => {
    it('checks actual devnet genesis, executable program and deployed collateral', async () => {
      const connection = connectionFor();
      await guard(connection);
      expect((await connection.getAccountInfo(new PublicKey(PROGRAM)))?.executable).toBe(true);
      expect((await connection.getTokenSupply(new PublicKey(MINT))).value.decimals).toBe(6);
    }, 30000);
    it('confirms all six exact Pyth feed identities including the three xStock references', async () => {
      for (const symbol of Object.keys(FEEDS))
        expect((await feedInfo(symbol)).id).toBe(FEEDS[symbol]);
    }, 60000);
    it('retrieves actual signed prices at the exact publish second or reports Pyth authentication', async (t) => {
      try {
        const latest = await fetchPrice('SOL');
        const historical = await fetchPrice('SOL', latest.publishTime);
        expect(historical.publishTime).toBe(latest.publishTime);
        expect(historical.price).toBeGreaterThan(0);
        expect(() => parseHermes(historical.hermes, 'SOL', latest.publishTime - 1)).toThrow(
          'exact publish time',
        );
      } catch (e) {
        if (!(e instanceof Error) || !e.message.startsWith('Setup required: PYTH_API_KEY')) throw e;
        console.info('BLOCKED: Setup required: PYTH_API_KEY');
        t.skip('Setup required: PYTH_API_KEY');
      }
    }, 50000);
    it('scans a real devnet pm-AMM market history and parses successful transactions, with no invented totals', async (t) => {
      const connection = connectionFor();
      await guard(connection);
      const client = PmAmmClient.readOnly(connection, new PublicKey(PROGRAM), new PublicKey(MINT));
      const market = (await client.fetchAllMarkets()).find(
        (m) => m.account.collateralMint.toBase58() === MINT,
      );
      expect(market).toBeDefined();
      const rows = await connection.getSignaturesForAddress(market!.publicKey, { limit: 10 });
      const successful = rows.find((r) => !r.err);
      if (!successful) {
        console.info('BLOCKED: no successful transaction in sampled market');
        return t.skip('No successful sampled transaction');
      }
      const tx = await connection.getParsedTransaction(successful.signature, {
        maxSupportedTransactionVersion: 0,
      });
      if (!tx) {
        console.info('BLOCKED: Setup required: XORR_MARKETS_ARCHIVE_RPC');
        return t.skip('Setup required: XORR_MARKETS_ARCHIVE_RPC');
      }
      const parsed = parseMarketTransaction(tx, new Set([market!.publicKey.toBase58()]), MINT);
      expect(parsed.swaps).toBeInstanceOf(Array);
      const stats = await scanMarketHistory(
        [{ market: market!.publicKey.toBase58() }],
        connection,
        { cluster: 'devnet', collateralMint: MINT },
      );
      expect(stats.source).toBe('chain transaction history');
      expect(stats.history.sampleSignatures.length).toBeLessThanOrEqual(20);
      for (const row of stats.history.sampleSignatures) {
        expect(row.signature).toMatch(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/);
        expect(row.slot).toBeGreaterThan(0);
      }
      if (!stats.complete) {
        expect(stats.uniqueTraderWallets).toBeNull();
        expect(stats.volumeUsdc).toBeNull();
        expect(stats.setupRequired).toContain('XORR_MARKETS_ARCHIVE_RPC');
      } else {
        expect(stats.swaps).toBeGreaterThanOrEqual(0);
        expect(stats.creatorFeesUsdc).toMatch(/^\d+\.\d{6}$/);
      }
      console.info(
        `Actual devnet history: ${stats.history.successfulSignatures} signatures; complete=${stats.complete}`,
      );
    }, 60000);
    it('serves only the configured XORR creator and chain stats, or reports setup without labeling other markets XORR', async (t) => {
      if (!process.env.XORR_KEEPER_PUBLIC_KEY) {
        const response = await predictRoutes.request('/predict/ours');
        if (response.status === 409) {
          expect(await response.json()).toMatchObject({
            status: 'blocked',
            error: expect.stringContaining('Setup required: XORR_KEEPER_PUBLIC_KEY'),
          });
          console.info('BLOCKED: Setup required: XORR_KEEPER_PUBLIC_KEY');
          return t.skip('Setup required: XORR_KEEPER_PUBLIC_KEY');
        }
      }
      const result = await xorr.xorrMarkets('devnet', true);
      expect(
        result.markets.every((m) => m.creator === result.creator && m.cluster === 'devnet'),
      ).toBe(true);
      expect((await xorr.stats('devnet')).source).toBe('chain transaction history');
    }, 60000);
    for (const cluster of ['mainnet-beta', 'devnet'] as const)
      it(`reads public ${cluster} stats or names its actual setup blocker`, async (t) => {
        const response = await predictRoutes.request(`/predict/stats?cluster=${cluster}`);
        const body = (await response.json()) as Record<string, any>;
        if (response.status === 409) {
          expect(body.status).toBe('blocked');
          expect(body.error).toContain('Setup required:');
          console.info(`BLOCKED: public ${cluster} stats requires creator setup`);
          return t.skip('Dedicated creator setup required; no totals invented');
        }
        expect(response.status).toBe(200);
        expect(body.cluster).toBe(cluster);
        expect(body.program).toBe(PROGRAM);
        expect(body.source).toBe('chain transaction history');
        expect(body.history.sampleSignatures).toBeInstanceOf(Array);
        expect(body.perMarket.length).toBe(body.markets);
      }, 60000);
    it('keeps mainnet creator activation blocked and never substitutes devnet as an economic hedge', async () => {
      const result = await xorr.hedge({ market: 'SOL', side: 'long', entryPrice: 100 });
      if (!process.env.XORR_MARKETS_MAINNET_CREATOR)
        expect(result).toMatchObject({
          proposal: null,
          economicHedge: false,
          status: expect.stringContaining('BLOCKED: Nick'),
        });
      expect(result.cluster).toBe('mainnet-beta');
    }, 30000);
    for (const action of ['creation', 'resolution'] as const)
      it(`simulates unsigned keeper ${action} on real devnet, or reports the actual setup blocker`, async (t) => {
        let creator: string;
        try {
          creator = await publicCreator();
        } catch (e) {
          if (!(e instanceof Error) || !e.message.startsWith('Setup required:')) throw e;
          console.info('BLOCKED: Setup required: XORR_KEEPER_PUBLIC_KEY');
          return t.skip('Setup required: XORR_KEEPER_PUBLIC_KEY');
        }
        if (!process.env.PYTH_API_KEY) {
          console.info('BLOCKED: Setup required: PYTH_API_KEY');
          return t.skip('Setup required: PYTH_API_KEY');
        }
        const connection = connectionFor();
        await guard(connection);
        const owner = new PublicKey(creator),
          client = PmAmmClient.readOnly(connection, new PublicKey(PROGRAM), new PublicKey(MINT));
        if ((await connection.getBalance(owner)) < 50000000) {
          console.info('BLOCKED: fund devnet creator SOL');
          return t.skip('Fund devnet creator SOL');
        }
        const instructions = [ComputeBudgetProgram.setComputeUnitLimit({ units: 1400000 })];
        if (action === 'creation') {
          const price = await fetchPrice('SOL'),
            template = TEMPLATES[0]!,
            endTs = nextEnd(template) + 3600;
          const marketId = marketIdFor(creator, template, endTs),
            market = client.marketPda(marketId);
          if (await client.fetchMarket(market))
            return t.skip(
              'Deterministic simulation market already exists; no existing market replaced',
            );
          const ata = getAssociatedTokenAddressSync(new PublicKey(MINT), owner);
          const balance = await connection.getAccountInfo(ata);
          if (
            !balance ||
            BigInt((await connection.getTokenAccountBalance(ata)).value.amount) <
              depositAmount().raw
          ) {
            console.info('BLOCKED: fund devnet creator mUSDC');
            return t.skip('Fund devnet creator mUSDC');
          }
          instructions.push(
            await client.ix.initializeMarket({
              authority: owner,
              marketId,
              endTs,
              name: questionFor('SOL', strikeFor(price, 1), endTs),
              initialPriceBps: 5000,
            }),
            createAssociatedTokenAccountIdempotentInstruction(
              owner,
              ata,
              owner,
              new PublicKey(MINT),
            ),
            await client.ix.depositLiquidity({
              signer: owner,
              market,
              amount: depositAmount().raw,
            }),
          );
        } else {
          const m = (await xorr.xorrMarkets('devnet', true)).markets.find(
            (m) => !m.resolved && m.endTs <= Date.now() / 1000,
          );
          if (!m) {
            console.info('BLOCKED: no expired unresolved XORR market');
            return t.skip('No expired unresolved XORR market');
          }
          const price = await fetchPrice(m.symbol, m.endTs),
            side = classifyOutcome(price, m.strike);
          if (side === 'unresolved')
            return t.skip('Exact-time confidence interval is ambiguous; no outcome invented');
          instructions.push(
            await client.ix.resolveMarket({ signer: owner, market: new PublicKey(m.market), side }),
          );
        }
        const { blockhash } = await connection.getLatestBlockhash('confirmed');
        const tx = new VersionedTransaction(
          new TransactionMessage({
            payerKey: owner,
            recentBlockhash: blockhash,
            instructions,
          }).compileToV0Message(),
        );
        expect(tx.signatures.every((s) => s.every((b) => b === 0))).toBe(true);
        const result = await connection.simulateTransaction(tx, {
          sigVerify: false,
          commitment: 'confirmed',
        });
        expect(result.value.err).toBeNull();
        expect(result.value.unitsConsumed).toBeGreaterThan(0);
      }, 60000);
  },
);
