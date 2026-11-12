import { createHmac, randomBytes } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it, type TestContext } from 'vitest';
import { VersionedTransaction } from '@solana/web3.js';
import * as jupiter from './jupiter.js';
import * as pmamm from './pmamm.js';
import { PredictionError, USDC } from './shared.js';
import { gate } from './compliance.js';
import { assertUnsigned, mainnetConnection } from '../perps/shared.js';
import { SENDER_TIP_ACCOUNT } from '../../trade/pipeline.js';
import { predictRoutes } from '../../routes/predict.js';

const probe = SENDER_TIP_ACCOUNT.toBase58();
const jupOwner = process.env.PREDICT_TEST_OWNER || probe;
const pmOwner = process.env.PMAMM_TEST_OWNER || probe;
const savedRegionSecret = process.env.PREDICT_REGION_SECRET;
let country: string | undefined;
let headers: Headers;
let jupEvents: Awaited<ReturnType<typeof jupiter.events>>;
let pmMarkets: Awaited<ReturnType<typeof pmamm.markets>>;
function blocked(t: TestContext, reason: string): never {
  console.info(`BLOCKED: ${reason}`);
  return t.skip(reason);
}
function jupRegion(t: TestContext) {
  if (!country)
    return blocked(t, 'Actual egress region unavailable; no geographic assertion invented');
  try {
    gate('jupiter', country);
  } catch {
    return blocked(t, 'Actual egress region is restricted or requires subdivision');
  }
  return country;
}
async function checkPrepared(result: { unsignedTx: string; signWith: string }, rpc: string) {
  const tx = VersionedTransaction.deserialize(Buffer.from(result.unsignedTx, 'base64'));
  assertUnsigned(tx, result.signWith);
  const sim = await (
    await mainnetConnection(rpc)
  ).simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
  expect(sim.value.err).toBeNull();
  expect(sim.value.unitsConsumed).toBeGreaterThan(0);
}
describe.skipIf(process.env.LIVE !== '1')(
  'prediction mainnet, real APIs only; no keys, signing or sends',
  () => {
    beforeAll(async () => {
      // Verify actual outbound country; never spoof an eligible region for a live request.
      const trace = await fetch('https://www.cloudflare.com/cdn-cgi/trace', {
        signal: AbortSignal.timeout(20000),
      }).then((r) => r.text());
      country = /^loc=([A-Z]{2})$/m.exec(trace)?.[1];
      const ephemeral = randomBytes(32).toString('hex');
      process.env.PREDICT_REGION_SECRET = ephemeral;
      const timestamp = String(Math.floor(Date.now() / 1000));
      headers = new Headers({
        'x-xorr-region-country': country ?? 'XX',
        'x-xorr-region-timestamp': timestamp,
        'x-xorr-region-signature': createHmac('sha256', ephemeral)
          .update(`${country ?? 'XX'}.${timestamp}`)
          .digest('hex'),
        'x-xorr-prediction-eligibility': 'accepted',
      });
    }, 30000);
    afterAll(() => {
      if (savedRegionSecret === undefined) delete process.env.PREDICT_REGION_SECRET;
      else process.env.PREDICT_REGION_SECRET = savedRegionSecret;
    });
    it('discovers real events/markets across Polymarket, Kalshi and Forecast', async (t) => {
      jupEvents = await jupiter.events({ start: 0, end: 1 }, jupRegion(t));
      expect(jupEvents.pages.map((p) => p.provider)).toEqual(['polymarket', 'kalshi', 'bisonfi']);
      expect(jupEvents.data.length).toBeGreaterThan(0);
      for (const provider of jupiter.providers)
        expect(jupEvents.data.some((e) => e.markets?.some((m) => m.provider === provider))).toBe(
          true,
        );
      console.info(`Observed Jupiter events: ${jupEvents.data.length}, three providers`);
    }, 45000);
    it('reads real YES/NO prices, rules, event details and wallet positions', async (t) => {
      const region = jupRegion(t);
      const rows = jupEvents ?? (await jupiter.events({ start: 0, end: 1 }, region));
      const event = rows.data.find((e) => e.markets?.some((m) => m.provider === 'polymarket'))!;
      const m = event.markets![0]!;
      const p = await jupiter.prices(m.marketId, region);
      expect(p.yes.buyCents).toBeGreaterThan(0);
      expect(p.no.buyCents).toBeGreaterThanOrEqual(0);
      expect((await jupiter.event(event.eventId, region)).eventId).toBe(event.eventId);
      expect((await jupiter.positions(jupOwner, region)).data).toBeInstanceOf(Array);
    }, 45000);
    for (const provider of ['polymarket', 'kalshi', 'bisonfi'] as const) {
      it(`builds real ${provider} quotes/unsigned buys and simulates, or reports exact setup blockers`, async (t) => {
        const region = jupRegion(t);
        const rows = jupEvents ?? (await jupiter.events({ start: 0, end: 1 }, region));
        const m = rows.data
          .flatMap((e) => e.markets ?? [])
          .find((m) => m.provider === provider && m.status === 'open' && m.tradable !== false);
        if (!m) return blocked(t, `${provider}: no tradable market in observed live page`);
        for (const side of provider === 'bisonfi' ? (['yes'] as const) : (['yes', 'no'] as const)) {
          try {
            const q = await jupiter.quote(
              { market: m.marketId, side, action: 'buy', amount: '5', owner: jupOwner },
              region,
            );
            expect(q.amountInRaw).toBe('5000000');
            expect(q.platformFee.display).toBe('0% fee');
            await checkPrepared(
              await jupiter.buildTrade(
                { market: m.marketId, side, action: 'buy', amount: '5', owner: jupOwner },
                region,
              ),
              'PREDICT_RPC',
            );
          } catch (e) {
            if (e instanceof PredictionError && e.message.startsWith('Setup required:'))
              return blocked(t, e.message);
            if (e instanceof PredictionError && e.message.includes('kalshi_buys_disabled'))
              return blocked(t, e.message);
            throw e;
          }
        }
      }, 90000);
    }
    it('Jupiter sells only real owned positions and simulates unsigned bytes', async (t) => {
      const region = jupRegion(t);
      if (!process.env.PREDICT_TEST_OWNER)
        return blocked(t, 'Setup required: PREDICT_TEST_OWNER (public wallet with open contracts)');
      const p = (await jupiter.positions(jupOwner, region)).data.find(
        (p) => !p.claimed && !p.claimable && BigInt(p.contractsMicro) > 0n,
      );
      if (!p) return blocked(t, 'Setup required: PREDICT_TEST_OWNER (open position)');
      const raw = BigInt(p.contractsMicro),
        decimal = `${raw / 1000000n}.${(raw % 1000000n).toString().padStart(6, '0')}`;
      await checkPrepared(
        await jupiter.buildTrade(
          {
            owner: jupOwner,
            market: p.marketId,
            position: p.pubkey,
            side: p.isYes ? 'yes' : 'no',
            action: 'sell',
            amount: decimal,
          },
          region,
        ),
        'PREDICT_RPC',
      );
    }, 60000);
    it('Jupiter claims a real winning position and simulates unsigned bytes', async (t) => {
      const region = jupRegion(t);
      if (!process.env.PREDICT_TEST_OWNER)
        return blocked(t, 'Setup required: PREDICT_TEST_OWNER (claimable winning position)');
      const p = (await jupiter.positions(jupOwner, region)).data.find(
        (p) => p.claimable && !p.claimed,
      );
      if (!p) return blocked(t, 'Setup required: PREDICT_TEST_OWNER (claimable winning position)');
      const result = await jupiter.buildClaim({ owner: jupOwner, position: p.pubkey }, region);
      if ('unsignedTx' in result) await checkPrepared(result, 'PREDICT_RPC');
      else expect(result).toMatchObject({ requiresClaim: false, settlement: 'auto' });
    }, 60000);
    it('reads actual mainnet USDC pm-AMM markets and spot prices', async () => {
      pmMarkets = await pmamm.markets({ includeClosed: true });
      expect(pmMarkets.length).toBeGreaterThan(0);
      expect(pmMarkets.every((m) => m.collateralMint === USDC.toBase58())).toBe(true);
      const p = await pmamm.prices(pmMarkets[0]!.market);
      expect(p.yesCents + p.noCents).toBeCloseTo(100, 6);
      console.info(
        `Observed pm-AMM markets: ${pmMarkets.length}; tradable: ${pmMarkets.filter((m) => m.tradable).length}`,
      );
    }, 45000);
    it('reads pm-AMM token positions from the actual wallet', async () => {
      expect(await pmamm.positions(pmOwner)).toBeInstanceOf(Array);
    }, 45000);
    it('pm-AMM quotes buys/sells on both sides from live accrued reserves', async (t) => {
      const m = (pmMarkets ?? (await pmamm.markets())).find((m) => m.tradable);
      if (!m)
        return blocked(
          t,
          'pm-AMM mainnet has no unexpired liquid USDC markets; no synthetic market created',
        );
      for (const action of ['buy', 'sell'] as const)
        for (const side of ['yes', 'no'] as const) {
          const q = await pmamm.quote({ market: m.market, side, action, amount: '5' });
          expect(BigInt(q.amountOutRaw)).toBeGreaterThan(0n);
          expect(BigInt(q.feeRaw)).toBeGreaterThan(0n);
        }
    }, 60000);
    for (const action of ['buy', 'sell'] as const)
      it(`pm-AMM unsigned ${action} simulates on mainnet`, async (t) => {
        const m = (pmMarkets ?? (await pmamm.markets())).find((m) => m.tradable);
        if (!m) return blocked(t, 'pm-AMM mainnet has no unexpired liquid USDC markets');
        if (!process.env.PMAMM_TEST_OWNER)
          return blocked(
            t,
            'Setup required: PMAMM_TEST_OWNER (public wallet funded with SOL/USDC or shares)',
          );
        await checkPrepared(
          await pmamm.buildTrade({
            market: m.market,
            side: 'yes',
            action,
            amount: '5',
            owner: pmOwner,
          }),
          'PMAMM_RPC',
        );
      }, 60000);
    it('pm-AMM claim builds and simulates a real winning holding', async (t) => {
      if (!process.env.PMAMM_TEST_OWNER)
        return blocked(t, 'Setup required: PMAMM_TEST_OWNER (winning tokens and SOL)');
      const p = (await pmamm.positions(pmOwner)).find((p) => BigInt(p.claimableUsdcRaw) > 0n);
      if (!p) return blocked(t, 'Setup required: PMAMM_TEST_OWNER (winning tokens)');
      await checkPrepared(
        await pmamm.buildClaim({ owner: pmOwner, market: p.market }),
        'PMAMM_RPC',
      );
    }, 60000);
    it('HTTP routes return actual mainnet events, prices and positions', async (t) => {
      const region = jupRegion(t);
      // Refresh the actual-region assertion after the earlier builds/rate-limited reads.
      const timestamp = String(Math.floor(Date.now() / 1000));
      headers.set('x-xorr-region-timestamp', timestamp);
      headers.set(
        'x-xorr-region-signature',
        createHmac('sha256', process.env.PREDICT_REGION_SECRET!)
          .update(`${region}.${timestamp}`)
          .digest('hex'),
      );
      for (const path of [
        '/predict/jupiter/events?start=0&end=1&provider=kalshi',
        `/predict/jupiter/positions?owner=${jupOwner}`,
        '/predict/pmamm/markets?includeClosed=true',
        `/predict/pmamm/positions?owner=${pmOwner}`,
      ]) {
        const r = await predictRoutes.request(path, { headers });
        expect(r.status, path).toBe(200);
        expect(await r.json()).toBeTruthy();
      }
    }, 60000);
  },
);
