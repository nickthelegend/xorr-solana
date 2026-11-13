/**
 * Triad on Solana mainnet, real chain only. Funded owners are real public accounts found at
 * run time (predictor/order scans and wallet balances); every built transaction is replayed
 * with simulateTransaction(sigVerify:false, replaceRecentBlockhash:true). Nothing signs or sends.
 *
 *   cd server && LIVE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run \
 *     --config vitest.predict.config.ts src/venues/predict/triad.live.test.ts
 */
import { createRequire } from 'node:module';
import { describe, expect, it, type TestContext } from 'vitest';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import type * as TriadSdk from '@triadxyz/triad-protocol';
import { assertUnsigned, withScanConnection } from '../perps/shared.js';
import { replay, walletBalances } from '../perps/funded-accounts.js';
import * as triad from './triad.js';

const sdk = createRequire(import.meta.url)('@triadxyz/triad-protocol') as typeof TriadSdk & {
  default: typeof TriadSdk.default;
};
/** Public mainnet RPC throttles bursts (HTTP 429); test-only backoff, never in the adapter. */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= 5 || !/429|rate limit|unavailable/i.test(String((e as Error).message)))
        throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}
const balancesOf = async (owners: string[]) => {
  const out = new Map<string, { sol: number; usdc: number; usdt: number }>();
  for (let i = 0; i < owners.length; i += 33)
    for (const [k, v] of await retry(() => walletBalances(owners.slice(i, i + 33)))) out.set(k, v);
  return out;
};
function blocked(t: TestContext, reason: string): never {
  console.info(`BLOCKED: ${reason}`);
  return t.skip(reason);
}
async function checked(
  t: TestContext,
  label: string,
  build: () => Promise<{ unsignedTx: string; signWith: string }>,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const built = await build();
    const tx = VersionedTransaction.deserialize(Buffer.from(built.unsignedTx, 'base64'));
    assertUnsigned(tx, built.signWith);
    const r = await retry(() => replay(built.unsignedTx));
    // Load-balanced public nodes can lag the blockhash; the build itself already simulated twice.
    if (!r.ok && JSON.stringify(r.err).includes('BlockhashNotFound')) continue;
    console.info(
      `${label}: ${r.ok ? 'PASS' : 'FAIL'} ${r.unitsConsumed} CU, ${r.logSummary.join(' | ')}`,
    );
    expect(r.err).toBeNull();
    expect(r.programs).toContain(triad.PROGRAM.toBase58());
    return r;
  }
  return blocked(t, `${label}: public RPC kept returning BlockhashNotFound`);
}
type Holding = { owner: string; market: string; side: 'yes' | 'no'; sharesRaw: bigint };
async function holders(): Promise<Holding[]> {
  return withScanConnection('TRIAD_RPC', async (connection) => {
    const client = new sdk.default(connection as never, { publicKey: PublicKey.default } as never, {
      commitment: 'confirmed',
    });
    const orders = (await client.program.account.predictorOrder.all()).map((o) =>
      sdk.formatPredictorOrder(o.account, o.publicKey),
    );
    const open = orders.filter((o) => o.orderStatus === 'open' && BigInt(o.shares) > 0n);
    const predictors: Awaited<ReturnType<typeof client.program.account.predictor.fetchMultiple>> =
      [];
    for (let i = 0; i < open.length; i += 100)
      predictors.push(
        ...(await client.program.account.predictor.fetchMultiple(
          open.slice(i, i + 100).map((o) => new PublicKey(o.predictor)),
        )),
      );
    return open.flatMap((o, i) => {
      const p = predictors[i];
      if (!p || p.customerId !== triad.CUSTOMER_ID) return [];
      return [
        {
          owner: p.authority.toBase58(),
          market: o.marketId,
          side: o.orderDirection === 'hype' ? ('yes' as const) : ('no' as const),
          sharesRaw: BigInt(o.shares),
        },
      ];
    });
  });
}

describe.skipIf(process.env.LIVE !== '1')(
  'Triad mainnet, real chain; no keys, signing or sends',
  () => {
    let held: Holding[] = [];
    it('lists open USDC markets with on-chain marks normalized to USD 0–1', async () => {
      const rows = await retry(() => triad.markets());
      expect(rows.length).toBeGreaterThan(0);
      for (const m of rows) {
        expect(m.venue).toBe('triad');
        expect(m.tradable).toBe(true);
        expect(m.yesPrice).toBeGreaterThanOrEqual(0);
        expect(m.yesPrice).toBeLessThanOrEqual(1);
        expect(m.collateralMint).toBe('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
      }
      const events = await retry(() => triad.events());
      expect(events.every((e) => e.markets.length > 0)).toBe(true);
      console.info(
        `Triad: ${rows.length} open USDC markets in ${events.length} events; top "${rows[0]!.question}" ${rows[0]!.yesCents.toFixed(2)}¢ YES`,
      );
    }, 120_000);
    it('reads one market, its order book and prices', async () => {
      const top = (await retry(() => triad.markets()))[0]!;
      const [detail, prices] = [
        await retry(() => triad.market(top.market)),
        await retry(() => triad.prices(top.market)),
      ];
      expect(detail.address).toBe(top.address);
      expect(prices.yesCents).toBeCloseTo(detail.yesCents, 6);
      for (const p of [
        detail.book.yes.ask,
        detail.book.yes.bid,
        detail.book.no.ask,
        detail.book.no.bid,
      ])
        if (p != null) expect(p > 0 && p <= 1).toBe(true);
      console.info(`Triad ${top.market} book: ${JSON.stringify(detail.book)}`);
    }, 60_000);
    it('reads real positions for a real holder', async (t) => {
      held = await retry(holders);
      if (!held.length) return blocked(t, 'No customer-7 predictor holds open Triad shares');
      const first = held[0]!;
      const pos = await retry(() => triad.positions(first.owner));
      expect(pos.data.some((p) => p.market === first.market && p.side === first.side)).toBe(true);
      console.info(
        `Triad positions ${first.owner}: ${pos.data.length}, balance ${pos.balanceUsdc} USDC`,
      );
    }, 180_000);
    it('builds and replays a sell for a real holder against a resting bid', async (t) => {
      if (!held.length) held = await retry(holders);
      const sol = await balancesOf([...new Set(held.map((h) => h.owner))]);
      for (const h of held.filter((x) => (sol.get(x.owner)?.sol ?? 0) >= 0.002)) {
        const prices = await retry(() => triad.prices(h.market)).catch(() => null);
        const bid = prices?.book[h.side].bidCents;
        if (bid == null || bid <= 0) continue;
        const amount = triad.micro(h.sharesRaw > 1_000_000n ? 1_000_000n : h.sharesRaw);
        try {
          const built = await retry(() =>
            triad.buildTrade({
              market: h.market,
              side: h.side,
              action: 'sell',
              amount,
              owner: h.owner,
              slippageBps: 1000,
            }),
          );
          await checked(
            t,
            `Triad sell ${amount} ${h.side} of ${h.market} for ${h.owner}`,
            async () => built,
          );
          return;
        } catch (e) {
          // Linked (mirrored) bids are not market-sellable; try the next holder.
          if (!/No resting|fills only|moves the price/.test((e as Error).message)) throw e;
        }
      }
      return blocked(t, 'No SOL-funded holder has a market-sellable resting bid on its side');
    }, 400_000);
    it('builds and replays a buy, depositing wallet USDC when the Triad balance is short', async (t) => {
      if (!held.length) held = await retry(holders);
      const owners = [...new Set(held.map((h) => h.owner))];
      const balances = await balancesOf(owners);
      const funded = owners.filter(
        (o) => (balances.get(o)?.usdc ?? 0) >= 1.5 && (balances.get(o)?.sol ?? 0) >= 0.003,
      );
      const asks: { market: string; side: 'yes' | 'no' }[] = [];
      for (const m of (await retry(() => triad.markets())).slice(0, 40)) {
        const p = await retry(() => triad.prices(m.market));
        for (const side of ['yes', 'no'] as const)
          if (p.book[side].askCents != null) asks.push({ market: m.market, side });
      }
      for (const owner of funded.slice(0, 5))
        for (const { market, side } of asks) {
          try {
            const built = await retry(() =>
              triad.buildTrade({
                market,
                side,
                action: 'buy',
                amount: '1',
                owner,
                slippageBps: 1000,
              }),
            );
            await checked(
              t,
              `Triad buy 1 USDC ${side} of ${market} for ${owner} (Triad balance ${built.quote.predictorBalanceUsdc})`,
              async () => built,
            );
            return;
          } catch (e) {
            if (!/No resting|fills only|moves the price|Needs/.test((e as Error).message)) throw e;
          }
        }
      return blocked(
        t,
        `No funded holder (${funded.length} with ≥1.5 USDC) found a fillable 1 USDC ask`,
      );
    }, 600_000);
    it('claim: needs a resolved market with payouts allowed and a winning holder', async (t) => {
      const all = await retry(() => triad.markets({ includeClosed: true }));
      const payable = all.filter(
        (m) => m.resolved && m.payoutAllowed && (m.winner === 'yes' || m.winner === 'no'),
      );
      if (!held.length) held = await retry(holders);
      const winner = held.find((h) =>
        payable.some((m) => m.market === h.market && m.winner === h.side),
      );
      if (!winner)
        return blocked(
          t,
          `${payable.length} resolved markets allow payout; no open winning customer-7 holding`,
        );
      await checked(t, `Triad claim ${winner.market} for ${winner.owner}`, () =>
        triad.buildClaim({ owner: winner.owner, market: winner.market }),
      );
    }, 180_000);
  },
);
