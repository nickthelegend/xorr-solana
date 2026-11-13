import { createPhoenixClient } from '@ellipsis-labs/rise';
import { VersionedTransaction } from '@solana/web3.js';
import { describe, expect, it, type TestContext } from 'vitest';
import * as phoenix from './phoenix.js';
import * as jupiter from './jupiter.js';
import { assertUnsigned, mainnetConnection } from './shared.js';
import { SENDER_TIP_ACCOUNT } from '../../trade/pipeline.js';
import { perpsRoutes } from '../../routes/perps.js';
import { venueIds } from './index.js';

const publicProbe = SENDER_TIP_ACCOUNT.toBase58(); // Existing public account; no private key is accessed.
const phoenixOwner = process.env.PHOENIX_AUTHORITY || publicProbe;
const jupiterOwner = process.env.JUPPERPS_AUTHORITY || publicProbe;
const phoenixAccounts = {
  traderPdaIndex: Number(process.env.PHOENIX_TRADER_PDA_INDEX || 0),
  subaccountIndex: Number(process.env.PHOENIX_SUBACCOUNT_INDEX || 0),
};
const open = { market: 'SOL', side: 'long' as const, usd: 10, leverage: 2 };
function blocked(t: TestContext, reason: string) {
  console.info(`BLOCKED: ${reason}`);
  t.skip(reason);
}
async function checkPrepared(
  result:
    | { unsignedTx: string; computeUnits: number; signWith: string }
    | { signing: 'cosigned'; transaction: string; computeUnits: number; signWith: string },
  rpc: string,
) {
  const cosigned = 'signing' in result && result.signing === 'cosigned';
  const tx = VersionedTransaction.deserialize(
    Buffer.from('unsignedTx' in result ? result.unsignedTx : result.transaction, 'base64'),
  );
  if (cosigned) {
    // Venue co-signed (Jupiter keeper): the wallet is fee payer and its slot is still empty.
    expect(tx.message.staticAccountKeys[0]?.toBase58()).toBe(result.signWith);
    expect(tx.signatures[0]!.every((b) => b === 0)).toBe(true);
  } else assertUnsigned(tx, result.signWith);
  expect(result.computeUnits).toBeGreaterThan(0);
  const sim = await (
    await mainnetConnection(rpc)
  ).simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
  expect(sim.value.err).toBeNull();
  expect(sim.value.unitsConsumed).toBeGreaterThan(0);
}

describe.skipIf(process.env.LIVE !== '1')(
  'real perps mainnet reads and unsigned builds; never sends',
  () => {
    it('Phoenix discovers all live markets, marks, funding, tiers and fees', async () => {
      const client = createPhoenixClient({
        apiUrl: phoenix.API,
        auth: false,
        ws: false,
        timeout: 15000,
        rateLimitRetry: false,
      });
      try {
        const [source, rows] = await Promise.all([
          client.api.markets().getMarkets(),
          phoenix.perpMarkets(),
        ]);
        expect(rows.map((m) => m.market).sort()).toEqual(source.map((m) => m.symbol).sort());
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.find((m) => m.market === 'SOL')?.markPrice).toBeGreaterThan(0);
        console.info(`Observed Phoenix markets: ${rows.length}`);
        const f = await phoenix.funding('SOL');
        expect(f.intervalSeconds).toBeGreaterThan(0);
        expect(Number.isFinite(f.ratePercent)).toBe(true);
      } finally {
        client.dispose();
      }
    }, 60000);

    it('Phoenix quotes both sides against real depth with SDK liquidation estimates', async () => {
      for (const side of ['long', 'short'] as const) {
        const q = await phoenix.perpQuote({ ...open, side });
        expect(q.baseUnits).toBeGreaterThan(0);
        expect(q.fee).toBe(q.notionalUsd * q.feeRate);
        expect(q.liquidationPrice).toBeGreaterThan(0);
        expect(
          q.side === 'long'
            ? q.liquidationPrice! < q.entryPrice
            : q.liquidationPrice! > q.entryPrice,
        ).toBe(true);
        expect(q.platformFee.display).toBe('0% fee');
      }
    }, 45000);

    it('Phoenix reports actual onboarding capabilities and positions across subaccounts', async () => {
      const state = await phoenix.onboarding(phoenixOwner, phoenixAccounts);
      expect(typeof state.gated).toBe('boolean');
      expect([
        'needs_registration',
        'needs_activation',
        'needs_funding',
        'needs_subaccount',
        'unsupported_pda_index',
        'reduce_only',
        'frozen',
        'ready',
        'ready_via_cold_activation',
      ]).toContain(state.state);
      expect(Array.isArray(await phoenix.positions(phoenixOwner, phoenixAccounts))).toBe(true);
      console.info(`Observed Phoenix onboarding: ${state.state}; gated=${state.gated}`);
    }, 45000);

    it('Phoenix constructs a real unsigned open candidate for an explicit public authority', async () => {
      const result = await phoenix.buildOpenCandidate({
        ...open,
        authority: phoenixOwner,
        ...phoenixAccounts,
      });
      assertUnsigned(result.transaction, phoenixOwner);
      expect(
        result.transaction.message.staticAccountKeys.some((k) => k.equals(phoenix.PROGRAM)),
      ).toBe(true);
    }, 45000);

    it('Phoenix open simulates on mainnet with sigVerify:false or reports the actual account blocker', async (t) => {
      const result = await phoenix.buildOpenCandidate({
        ...open,
        authority: phoenixOwner,
        ...phoenixAccounts,
      });
      const c = await mainnetConnection('PHOENIX_RPC');
      const sim = await c.simulateTransaction(result.transaction, {
        sigVerify: false,
        commitment: 'confirmed',
      });
      if (sim.value.err && !result.onboardingState.canOpen) {
        return blocked(
          t,
          `Setup required: PHOENIX_AUTHORITY (${result.onboardingState.state}); mainnet simulation returned ${JSON.stringify(sim.value.err)}`,
        );
      }
      expect(sim.value.err).toBeNull();
      await checkPrepared(
        await phoenix.buildOpen({ ...open, authority: phoenixOwner, ...phoenixAccounts }),
        'PHOENIX_RPC',
      );
    }, 60000);

    it('Phoenix builds an entire-position reduce-only close and simulates it', async (t) => {
      if (!process.env.PHOENIX_AUTHORITY)
        return blocked(
          t,
          'Setup required: PHOENIX_AUTHORITY (registered funded trader with an open position)',
        );
      const p = (await phoenix.positions(phoenixOwner, phoenixAccounts)).find(
        (p) => p.subaccountIndex === phoenixAccounts.subaccountIndex,
      );
      if (!p)
        return blocked(
          t,
          'Setup required: PHOENIX_AUTHORITY (open position in selected subaccount)',
        );
      const result = await phoenix.buildClose({
        authority: phoenixOwner,
        market: p.market,
        ...phoenixAccounts,
      });
      expect(result.reduceOnly).toBe(true);
      await checkPrepared(result, 'PHOENIX_RPC');
    }, 60000);

    it('Phoenix TP/SL builds native position conditionals and simulates without submitting', async (t) => {
      if (!process.env.PHOENIX_AUTHORITY)
        return blocked(
          t,
          'Setup required: PHOENIX_AUTHORITY (open position and SOL for conditional-account rent)',
        );
      const p = (await phoenix.positions(phoenixOwner, phoenixAccounts)).find(
        (p) => p.subaccountIndex === phoenixAccounts.subaccountIndex,
      );
      if (!p?.markPrice)
        return blocked(t, 'Setup required: PHOENIX_AUTHORITY (open marked position)');
      const result = await phoenix.buildTpsl({
        authority: phoenixOwner,
        market: p.market,
        ...phoenixAccounts,
        takeProfit: p.markPrice * (p.side === 'long' ? 1.1 : 0.9),
        stopLoss: p.markPrice * (p.side === 'long' ? 0.9 : 1.1),
      });
      await checkPrepared(result, 'PHOENIX_RPC');
    }, 60000);

    it('Jupiter reads all three markets and on-chain borrow, reserve and fee data', async () => {
      const rows = await jupiter.perpMarkets();
      expect(rows.map((m) => m.market).sort()).toEqual(['BTC', 'ETH', 'SOL']);
      expect(rows.every((m) => m.markPrice > 0 && m.maxLeverage >= 1 && m.slot > 0)).toBe(true);
      const f = await jupiter.funding('SOL');
      expect(f.kind).toBe('borrow');
      expect(f.longRateHourly).toBeGreaterThanOrEqual(0);
      expect(f.shortRateHourly).toBeGreaterThanOrEqual(0);
    }, 45000);

    it('Jupiter quotes both sides with entry/impact fees and qualified liquidation estimates', async () => {
      for (const side of ['long', 'short'] as const) {
        const q = await jupiter.perpQuote({ ...open, side });
        expect(q.notionalUsd).toBe(20);
        expect(q.liquidationPrice).toBeGreaterThan(0);
        expect(
          side === 'long' ? q.liquidationPrice < q.markPrice : q.liquidationPrice > q.markPrice,
        ).toBe(true);
        expect(q.fee).toBeGreaterThanOrEqual(q.impactFee);
        expect(q.liquidationBasis).toContain('excludes');
      }
    }, 45000);

    it('Jupiter returns real positions for an explicit public wallet', async () => {
      expect(Array.isArray(await jupiter.positions(jupiterOwner))).toBe(true);
      await expect(
        jupiter.buildClose({
          owner: jupiterOwner,
          market: 'SOL',
          position: '11111111111111111111111111111111',
        }),
      ).rejects.toThrow('no open Jupiter position for this owner');
    }, 30000);

    it('Jupiter builds and simulates an owner-specific unsigned open or reports insufficient funds', async (t) => {
      try {
        await checkPrepared(
          await jupiter.buildOpen({ ...open, owner: jupiterOwner }),
          'JUPPERPS_RPC',
        );
      } catch (e) {
        if (e instanceof Error && e.message.startsWith('Setup required:'))
          return blocked(t, e.message);
        throw e;
      }
    }, 60000);

    it('Jupiter builds an unsigned close only for a position belonging to that owner', async (t) => {
      if (!process.env.JUPPERPS_AUTHORITY)
        return blocked(
          t,
          'Setup required: JUPPERPS_AUTHORITY (funded public wallet with an open position)',
        );
      const p = (await jupiter.positions(jupiterOwner))[0];
      if (!p) return blocked(t, 'Setup required: JUPPERPS_AUTHORITY (open position)');
      await checkPrepared(
        await jupiter.buildClose({
          owner: jupiterOwner,
          market: p.market,
          position: p.positionPubkey,
        }),
        'JUPPERPS_RPC',
      );
    }, 60000);

    it('Jupiter builds and simulates TP/SL for an owned position', async (t) => {
      if (!process.env.JUPPERPS_AUTHORITY)
        return blocked(t, 'Setup required: JUPPERPS_AUTHORITY (open position)');
      const p = (await jupiter.positions(jupiterOwner))[0];
      if (!p) return blocked(t, 'Setup required: JUPPERPS_AUTHORITY (open position)');
      const mark = Number(p.markPrice);
      await checkPrepared(
        await jupiter.buildTpsl({
          owner: jupiterOwner,
          market: p.market,
          position: p.positionPubkey,
          takeProfit: mark * (p.side === 'long' ? 1.1 : 0.9),
          stopLoss: mark * (p.side === 'long' ? 0.9 : 1.1),
        }),
        'JUPPERPS_RPC',
      );
    }, 60000);

    it('HTTP routes serialize real quotes, marks, funding, positions and onboarding', async () => {
      for (const venue of ['phoenix', 'jupperps']) {
        for (const path of [
          'markets',
          'mark?market=SOL',
          'funding?market=SOL',
          'quote?market=SOL&side=long&usd=10&leverage=2',
          `positions?owner=${venue === 'phoenix' ? phoenixOwner : jupiterOwner}`,
        ]) {
          const response = await perpsRoutes.request(`/perps/${venue}/${path}`);
          expect(response.status, `${venue}/${path}`).toBe(200);
          expect(await response.json()).toBeTruthy();
        }
      }
      expect(
        (await perpsRoutes.request(`/perps/phoenix/onboarding?owner=${phoenixOwner}`)).status,
      ).toBe(200);
      const response = await perpsRoutes.request(
        '/perps/quote?market=SOL&side=long&usd=10&leverage=2',
      );
      const result = (await response.json()) as { best: unknown; alternatives: unknown[] };
      expect(result.best).toBeTruthy();
      expect(result.alternatives).toHaveLength(venueIds.length);
    }, 60000);
  },
);
