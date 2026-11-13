/**
 * World (world.xyz) on Solana mainnet, chain reads only. No trade, price or claim
 * transaction exists to simulate: World co-signs its own fills (see world.ts). Nothing
 * signs or sends.
 *
 *   cd server && LIVE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run \
 *     --config vitest.predict.config.ts src/venues/predict/world.live.test.ts
 */
import { describe, expect, it } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { mainnetConnection, withScanConnection } from '../perps/shared.js';
import * as world from './world.js';
import { predictRoutes } from '../../routes/predict.js';

/** Public mainnet RPC throttles bursts (HTTP 429); test-only backoff, never in the adapter. */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= 6 || !/429|rate limit|unavailable/i.test(String((e as Error).message)))
        throw e;
      await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
    }
  }
}

describe.skipIf(process.env.LIVE !== '1')('World mainnet, chain reads only', () => {
  let top: Awaited<ReturnType<typeof world.markets>>['data'][number] | undefined;
  it('the program is live: executable, with successful transactions in the last day', async () => {
    const c = await mainnetConnection('WORLD_RPC');
    const info = await c.getAccountInfo(world.PROGRAM);
    expect(info?.executable).toBe(true);
    const sigs = await withScanConnection('WORLD_RPC', (s) =>
      s.getSignaturesForAddress(world.PROGRAM, { limit: 20 }),
    );
    const newest = sigs.find((s) => !s.err)?.blockTime ?? 0;
    expect(Date.now() / 1000 - newest).toBeLessThan(86_400);
    console.info(`World: latest successful tx ${new Date(newest * 1000).toISOString()}`);
  }, 60_000);
  it('lists real markets ranked by CASH locked, with on-chain names and no invented prices', async () => {
    const page = await world.markets({ start: 0, end: 10 });
    expect(page.pagination.total).toBeGreaterThan(100);
    expect(page.data).toHaveLength(10);
    for (const m of page.data) {
      expect(m.venue).toBe('world');
      expect(m.collateralMint).toBe(world.CASH.toBase58());
      // Names are World's labels: "Greece (Yes)" / "Greece (No)", "McLaren wins CC26" /
      // "McLaren doesn't win CC26".
      expect(m.yesName).toBeTruthy();
      expect(m.noName).toBeTruthy();
      expect(m.noName).not.toBe(m.yesName);
      expect(m.event).toBeTruthy();
      expect(m.yesCents).toBeNull();
      expect(m.tradable).toBe(false);
    }
    const locked = page.data.map((m) => BigInt(m.lockedCashRaw ?? '0'));
    expect(locked).toEqual([...locked].sort((a, b) => (b > a ? 1 : b < a ? -1 : 0)));
    top = page.data[0];
    console.info(
      `World: ${page.pagination.total} markets; top "${top!.title}" ${top!.lockedCash} CASH locked`,
    );
  }, 300_000);
  it('reads market detail: mints controlled by the market, question from on-chain metadata URI', async () => {
    const m = await retry(() => world.market(top!.market));
    expect(m.yesMint).toBe(top!.yesMint);
    expect(BigInt(m.yesSupplyRaw!)).toBeGreaterThan(0n);
    const ev = await retry(() => world.event(m.event!));
    expect(ev.markets.some((x) => x.market === m.market)).toBe(true);
    console.info(`World event ${ev.eventId}: ${ev.markets.length} outcome markets, ${ev.title}`);
    expect(m.metadataUri).toMatch(/^https:\/\/m\.world\.xyz\//);
    expect(typeof m.description).toBe('string');
    console.info(`World ${m.market}: ${m.description}`);
  }, 60_000);
  it('reads positions for a real holder found in recent fills of a top market', async (t) => {
    const c = await mainnetConnection('WORLD_RPC');
    const page = await world.markets({ start: 0, end: 10 });
    for (const m of page.data) {
      const sigs = await retry(() =>
        withScanConnection('WORLD_RPC', (s) =>
          s.getSignaturesForAddress(new PublicKey(m.yesMint), { limit: 5 }),
        ),
      );
      for (const sig of sigs.filter((x) => !x.err)) {
        const tx = await retry(() =>
          c.getTransaction(sig.signature, {
            maxSupportedTransactionVersion: 0,
            commitment: 'confirmed',
          }),
        ).catch(() => null); // v1 transactions are not decodable by this web3.js; skip them
        const owners = (tx?.meta?.postTokenBalances ?? [])
          .filter((b) => b.mint === m.yesMint && BigInt(b.uiTokenAmount.amount) > 0n && b.owner)
          .map((b) => b.owner!)
          .filter((o) => PublicKey.isOnCurve(new PublicKey(o).toBytes()));
        for (const owner of owners) {
          const pos = await retry(() => world.positions(owner));
          const row = pos.data.find((p) => p.market === m.market && p.side === 'yes');
          if (!row) continue;
          expect(BigInt(row.sharesRaw)).toBeGreaterThan(0n);
          console.info(
            `World positions ${owner}: ${pos.data.length} rows, ${pos.cash} CASH; ${row.shares} ${row.name}`,
          );
          return;
        }
      }
    }
    console.info('BLOCKED: no decodable recent fill named a current on-curve holder');
    t.skip();
  }, 300_000);
  it('routes refuse World pricing and trading with the documented blocker', async () => {
    const r = await predictRoutes.request(`/predict/world/prices?market=${top!.market}`);
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toBe(world.blocked.prices);
  });
  it('/predict/markets lists every venue with a venue field and reports gated ones', async () => {
    const r = await retry(async () => {
      const res = await predictRoutes.request('/predict/markets?limit=3');
      const body = (await res.json()) as {
        data: { venue: string }[];
        venues: { venue: string; status: string; error?: string; count: number }[];
      };
      if (body.venues.some((v) => /unavailable/.test(v.error ?? ''))) throw new Error('429 retry');
      return body;
    });
    const status = Object.fromEntries(r.venues.map((v) => [v.venue, v.status]));
    expect(status).toMatchObject({ pmamm: 'ok', triad: 'ok', world: 'ok', jupiter: 'blocked' });
    expect(new Set(r.data.map((d) => d.venue))).toEqual(
      new Set([
        'triad',
        'world',
        ...(r.venues.find((v) => v.venue === 'pmamm')!.count ? ['pmamm'] : []),
      ]),
    );
    console.info(`/predict/markets: ${JSON.stringify(r.venues)}`);
  }, 300_000);
});
