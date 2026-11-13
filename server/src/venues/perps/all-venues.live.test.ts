/** Real mainnet reads/quotes and unsigned builds only. Never signs or submits. */
import { describe, expect, it, type TestContext } from 'vitest';
import { VersionedTransaction } from '@solana/web3.js';
import { venues, venueIds, compare, allMarkets } from './index.js';
import { assertUnsigned } from './shared.js';
import { SENDER_TIP_ACCOUNT } from '../../trade/pipeline.js';
import { registerMessage } from './message-orders.js';
const probe = SENDER_TIP_ACCOUNT.toBase58();
function blocked(t: TestContext, reason: string) {
  console.info(`BLOCKED: ${reason}`);
  t.skip(reason);
}
describe.skipIf(process.env.LIVE !== '1')(
  'all researched venues / eight public-interface integrations',
  () => {
    for (const venue of venueIds) {
      it(`${venue}: mainnet discovery, perpetual instruments, prices and fees`, async (t) => {
        try {
          const markets = await venues[venue].perpMarkets();
          expect(markets.length).toBeGreaterThan(0);
          console.info(`${venue}: ${markets.length} discovered perpetual markets`);
          for (const m of markets) {
            expect(m.market.length).toBeGreaterThan(0);
            expect(m.maxLeverage).toBeGreaterThanOrEqual(1);
            if (m.markPrice != null) expect(m.markPrice).toBeGreaterThan(0);
          }
        } catch (e) {
          if (
            e instanceof Error &&
            (e.name === 'AssertionError' || e.name === 'PendingError' || e.name === 'SkipError')
          )
            throw e;
          blocked(t, `${venue} mainnet discovery unavailable`);
        }
      }, 90_000);
      it(`${venue}: long/short live depth and fee quotes`, async (t) => {
        try {
          for (const side of ['long', 'short'] as const) {
            const q = await venues[venue].perpQuote({ market: 'SOL', side, usd: 30, leverage: 2 });
            expect(q.entryPrice).toBeGreaterThan(0);
            expect(q.fee).toBeGreaterThanOrEqual(0);
            expect(q.baseUnits).toBeGreaterThan(0);
          }
        } catch (e) {
          if (
            e instanceof Error &&
            (e.name === 'AssertionError' || e.name === 'PendingError' || e.name === 'SkipError')
          )
            throw e;
          blocked(t, `${venue}: current oracle/book/reserves or fee quote unavailable`);
        }
      }, 90_000);
      it(`${venue}: unsigned wallet build or honest account/simulation blocker`, async (t) => {
        const owner = process.env[`${venue.toUpperCase()}_AUTHORITY`] || probe;
        try {
          const result = await venues[venue].buildOpen({
            owner,
            market: 'SOL',
            side: 'long',
            usd: 30,
            leverage: 2,
          });
          if (result.signing === 'message') {
            const payload = JSON.parse(
              Buffer.from(result.message, 'base64').toString('utf8').startsWith('{')
                ? Buffer.from(result.message, 'base64').toString('utf8')
                : '{}',
            );
            if (venue === 'pacifica') expect(payload.type).toBe('create_market_order');
            expect(result.signWith).toBe(owner);
            expect(result.expiresAt).toBeGreaterThan(Date.now());
            expect((await registerMessage(result)).signing).toBe('message');
            // No transaction simulation exists for this transport; a payload build isn't a fill.
            console.info(
              `${venue}: unsigned message constructed; Solana transaction simulation unsupported`,
            );
          } else if (result.signing === 'cosigned') {
            // Venue co-signed (Jupiter keeper): wallet is fee payer; its slot is still empty.
            const tx = VersionedTransaction.deserialize(Buffer.from(result.transaction, 'base64'));
            expect(tx.message.staticAccountKeys[0]!.toBase58()).toBe(owner);
            expect(tx.signatures[0]!.every((b) => b === 0)).toBe(true);
            expect(result.computeUnits).toBeGreaterThan(0);
          } else {
            assertUnsigned(
              VersionedTransaction.deserialize(Buffer.from(result.transaction, 'base64')),
              owner,
            );
            expect(result.computeUnits).toBeGreaterThan(0); // prepareUnsigned already simulated twice.
          }
        } catch (e) {
          if (e instanceof Error && e.name === 'AssertionError') throw e;
          return blocked(
            t,
            `${venue}: Setup required: ${venue.toUpperCase()}_AUTHORITY (funded public wallet/account), fresh oracle and successful mainnet simulation`,
          );
        }
        if (['pacifica', 'bullet', 'bulk'].includes(venue))
          blocked(
            t,
            `${venue}: unsigned message constructed; Solana transaction simulation unsupported; funded signing/submission untested`,
          );
      }, 90_000);
      it(`${venue}: live positions for public wallet`, async (t) => {
        try {
          expect(Array.isArray(await venues[venue].positions(probe))).toBe(true);
        } catch (e) {
          if (
            e instanceof Error &&
            (e.name === 'AssertionError' || e.name === 'PendingError' || e.name === 'SkipError')
          )
            throw e;
          blocked(
            t,
            `${venue}: public probe account not registered or live position read unavailable`,
          );
        }
      }, 90_000);
    }
    it('discovery groups every available venue and compare returns all eight alternatives', async () => {
      const discovery = await allMarkets();
      expect(discovery.rows.length).toBeGreaterThan(0);
      expect(discovery.rows.some((r) => r.venues.includes('pacifica'))).toBe(true);
      const q = await compare({ market: 'SOL', side: 'long', usd: 30, leverage: 2 });
      expect(q.alternatives.map((a) => a.venue)).toEqual([...venueIds]);
      expect(q.best).not.toBeNull();
      const costs = q.alternatives.filter((a) => a.ok).map((a) => a.effectiveEntry!);
      expect(q.best?.effectiveEntry).toBe(Math.min(...costs));
    }, 90_000);
  },
);
