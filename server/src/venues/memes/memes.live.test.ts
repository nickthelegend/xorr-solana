import { afterAll, describe, expect, it as baseIt, type TestContext } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { VersionedTransaction, PublicKey } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import { OnlinePumpSdk } from '@pump-fun/pump-sdk';
import {
  feed,
  token,
  chart,
  pumpCandidates,
  rugcheck,
  safety,
  curveState,
  quotePump,
  buildTrade,
} from './index.js';
import { connection, MemeError } from './shared.js';
import { quoteJupiter } from '../../trade/jupiter.js';
import { memesRoutes } from '../../routes/memes.js';
// Only known availability failures become explicit BLOCKED checks; assertions and decoding bugs fail.
const it = (name: string, work: (t: TestContext) => Promise<void>, timeout: number) =>
  baseIt(
    name,
    async (t) => {
      try {
        await work(t);
      } catch (error) {
        if (
          error instanceof MemeError &&
          error.status === 502 &&
          /HTTP (429|502|503|504)|unavailable/.test(error.message)
        )
          return blocked(t, error.message);
        throw error;
      }
    },
    timeout,
  );
const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
const PROBE = '4ACfpUFoaSD9bfPdeu6DBt89gB6ENTeHBXCAi87NhDEE';
const timings: Array<{ check: string; durationMs: number; result: string }> = [];
async function measured<T>(name: string, work: () => T | Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    const result = await work();
    timings.push({
      check: name,
      durationMs: Math.round(performance.now() - start),
      result: 'response received; assertions reported by Vitest',
    });
    return result;
  } catch (e) {
    timings.push({
      check: name,
      durationMs: Math.round(performance.now() - start),
      result: 'blocked or failed; see test output',
    });
    throw e;
  }
}
function blocked(t: TestContext, reason: string): never {
  console.info(`BLOCKED: ${reason}`);
  return t.skip();
}
async function simulate(result: Awaited<ReturnType<typeof buildTrade>>) {
  const tx = VersionedTransaction.deserialize(Buffer.from(result.transaction, 'base64'));
  expect(tx.signatures.every((s) => s.every((b) => b === 0))).toBe(true);
  expect(tx.message.staticAccountKeys[0]!.toBase58()).toBe(result.signWith);
  const conn = await connection(),
    sim = await conn.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
  expect(sim.value.err).toBeNull();
  expect(result.computeUnits).toBeGreaterThan(0);
  expect(result.quote.minimumOutRaw).toMatch(/^\d+$/);
}
describe.skipIf(process.env.LIVE !== '1')(
  'memes against actual APIs and mainnet, never broadcasts',
  () => {
    afterAll(async () => {
      await writeFile(
        '/tmp/xorr-v2-memes-latency.json',
        JSON.stringify(
          {
            observedAt: new Date().toISOString(),
            timings,
            landing: {
              count: 0,
              p50Ms: null,
              p95Ms: null,
              reason: 'Tests never send transactions',
            },
          },
          null,
          2,
        ),
      );
    });
    for (const kind of ['trending', 'new'] as const)
      it(`reads Solana GeckoTerminal ${kind} pools and real HTTP route`, async () => {
        const r = await measured(`${kind} feed (cold upstream)`, () => feed(kind));
        expect(r.pools.length).toBeGreaterThan(0);
        for (const p of r.pools) {
          expect(new PublicKey(p.mint)).toBeTruthy();
          expect(p.safety.badge).toBe('Unchecked');
        }
        const response = await measured(`${kind} feed route (cache)`, () =>
          memesRoutes.request(`/memes/feed?kind=${kind}`),
        );
        expect(response.status).toBe(200);
        expect(((await response.json()) as { pools: unknown }).pools).toEqual(r.pools);
      }, 30000);
    it('reads actual token price, market cap and liquidity, leaving unverified cap null', async () => {
      const r = await measured('token market (cold upstream)', () => token(WIF));
      expect(r.mint).toBe(WIF);
      expect(r.priceUsd).toBeGreaterThan(0);
      expect(r.liquidityUsd).toBeGreaterThan(0);
      expect(r.marketCapUsd === null || r.marketCapUsd > 0).toBe(true);
    }, 30000);
    it('reads actual pool OHLCV for the token chart', async () => {
      const p = (await feed('trending')).pools[0]!;
      const r = await measured('OHLCV (cold upstream)', () => chart(p.pool));
      expect(r.candles.length).toBeGreaterThan(1);
      expect(r.candles[0]!.length).toBe(6);
    }, 30000);
    it('reads RugCheck holder count, holder distribution, risks and LP reports', async () => {
      const r = await measured('RugCheck (cold upstream)', () => rugcheck(WIF));
      expect(r.mint).toBe(WIF);
      expect(r.totalHolders).toBeGreaterThan(0);
      expect(r.topHolders!.length).toBeGreaterThan(0);
      expect(r.markets!.length).toBeGreaterThan(0);
    }, 30000);
    it('cross-checks mint/freeze authorities and concentration on actual mainnet', async () => {
      const r = await measured('safety (mainnet + provider)', () => safety(WIF));
      expect(r.mintAuthority).toBeNull();
      expect(r.freezeAuthority).toBeNull();
      expect(
        r.top10AccountPct === null || (r.top10AccountPct > 0 && r.top10AccountPct <= 100),
      ).toBe(true);
      if (r.holders !== null) expect(r.holders).toBeGreaterThan(0);
      else expect(r.incomplete).toBe(true);
      const response = await memesRoutes.request(`/memes/tokens/${WIF}`);
      expect(response.status).toBe(200);
      expect(((await response.json()) as { safety: { mint: string } }).safety.mint).toBe(WIF);
    }, 60000);
    it('reads on-chain largest-account concentration when the RPC permits it', async (t) => {
      const r = await safety(WIF);
      if (r.top10AccountPct === null)
        return blocked(
          t,
          'Setup required: MEMES_RPC (RPC supporting getTokenLargestAccounts; public endpoint refused this read)',
        );
      expect(r.top10AccountPct).toBeGreaterThan(0);
    }, 30000);
    it('reads the live Pump global, fees and a mainnet curve', async () => {
      const conn = await connection(),
        sdk = new OnlinePumpSdk(conn);
      const [global, fees] = await measured('Pump global + fee config', () =>
        Promise.all([sdk.fetchGlobal(), sdk.fetchFeeConfig()]),
      );
      expect(global).toBeTruthy();
      expect(fees).toBeTruthy();
      const pool = (await feed('new')).pools.find((p) => p.mint.endsWith('pump'));
      expect(pool).toBeDefined();
      expect(await curveState(conn, new PublicKey(pool!.mint))).not.toBeNull();
    }, 60000);
    it('quotes an actual active pre-migration Pump curve', async (t) => {
      const candidates = process.env.MEMES_TEST_CURVE
        ? [process.env.MEMES_TEST_CURVE]
        : (await pumpCandidates()).slice(0, 5).map((p) => p.mint);
      const conn = await connection();
      for (const mint of candidates) {
        const curve = await curveState(conn, new PublicKey(mint));
        if (
          !curve ||
          curve.complete ||
          (!curve.quoteMint.equals(PublicKey.default) && !curve.quoteMint.equals(NATIVE_MINT))
        )
          continue;
        const q = await measured('Pump active-curve quote', () => quotePump(mint, '0.001', PROBE));
        expect(BigInt(q.outAmount)).toBeGreaterThan(0n);
        return;
      }
      return blocked(
        t,
        'Setup required: MEMES_TEST_CURVE (no active SOL curve in sampled real GeckoTerminal candidates)',
      );
    }, 60000);
    it('quotes actual SOL → WIF through Jupiter Swap V2', async (t) => {
      if (!process.env.JUPITER_API_KEY) return blocked(t, 'Setup required: JUPITER_API_KEY');
      const q = await measured('Jupiter Swap V2 quote', () =>
        quoteJupiter({
          inputMint: NATIVE_MINT.toBase58(),
          outputMint: WIF,
          amount: '10000000',
          slippageBps: 100,
        }),
      );
      expect(BigInt(q.outAmount)).toBeGreaterThan(0n);
    }, 30000);
    for (const venue of ['jupiter', 'pump'] as const)
      for (const action of ['buy', 'sell'] as const)
        it(`${venue} unsigned ${action} simulates on mainnet`, async (t) => {
          if (!process.env.MEMES_TEST_OWNER)
            return blocked(
              t,
              'Setup required: MEMES_TEST_OWNER (public mainnet wallet funded with SOL and selected tokens)',
            );
          if (venue === 'jupiter' && !process.env.JUPITER_API_KEY)
            return blocked(t, 'Setup required: JUPITER_API_KEY');
          if (venue === 'pump' && !process.env.MEMES_TEST_CURVE)
            return blocked(t, 'Setup required: MEMES_TEST_CURVE');
          const result = await measured(`${venue} ${action} build + simulations`, () =>
            buildTrade({
              owner: process.env.MEMES_TEST_OWNER!,
              mint: venue === 'pump' ? process.env.MEMES_TEST_CURVE! : WIF,
              action,
              ...(action === 'buy' ? { sol: '0.001' } : { percent: 25 as const }),
            }),
          );
          expect(result.venue).toBe(venue);
          await simulate(result);
        }, 90000);
  },
);
