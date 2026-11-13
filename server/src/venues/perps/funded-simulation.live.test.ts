/**
 * Funded mainnet simulation without money (step 9b). For every transaction venue, a real,
 * already-funded public account is discovered from chain reads or the venue's public API,
 * open/close/TP-SL are built for it through the adapters, and the returned bytes are
 * replayed with simulateTransaction(sigVerify:false, replaceRecentBlockhash:true).
 * Message venues: real public accounts are read with GET-only calls and payloads are checked
 * against the documented schemas. Nothing is signed, sent or submitted.
 *
 *   cd server && LIVE=1 SOLANA_RPC_URL=<by variable> VELOCITY_RPC=https://api.mainnet-beta.solana.com \
 *     npx vitest run --config vitest.perps.config.ts src/venues/perps/funded-simulation.live.test.ts
 */
import { describe, expect, it, type TestContext } from 'vitest';
import { VersionedTransaction } from '@solana/web3.js';
import * as fa from './funded-accounts.js';
import * as phoenix from './phoenix.js';
import * as jupiter from './jupiter.js';
import * as velocity from './velocity.js';
import * as gmtrade from './gmtrade.js';
import * as adrena from './adrena.js';
import * as pacifica from './pacifica.js';
import * as bullet from './bullet.js';
import * as bulk from './bulk.js';
import { onboarding, pacificaAccount, bulletAccount, bulkAccount } from './onboarding.js';
import { publicJson } from './public-api.js';

/**
 * The public mainnet endpoint (used for program-account scans) rate-limits bursts, and its
 * load-balanced nodes can briefly disagree on a fresh blockhash (BlockhashNotFound). Those
 * are retried with backoff here, in the test only; adapters never retry.
 */
async function retry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i + 1 >= attempts || !/429|rate limit|unavailable|BlockhashNotFound/i.test(String((e as Error).message)))
        throw e;
      await new Promise((r) => setTimeout(r, 8_000 * (i + 1)));
    }
  }
}
const memo = new Map<string, Promise<string[]>>();
const once = (key: string, fn: () => Promise<string[]>) => {
  if (!memo.has(key)) memo.set(key, retry(fn));
  return memo.get(key)!;
};
function blocked(t: TestContext, reason: string) {
  console.info(`BLOCKED: ${reason}`);
  t.skip(reason);
}
type Built = { transaction: string; signWith: string; signing?: string; computeUnits: number };
async function simulated(venue: string, op: string, built: Built) {
  const tx = VersionedTransaction.deserialize(Buffer.from(built.transaction, 'base64'));
  expect(tx.message.staticAccountKeys[0]!.toBase58()).toBe(built.signWith);
  expect(tx.signatures[0]!.every((b) => b === 0)).toBe(true);
  const r = await fa.replay(built.transaction);
  console.info(
    `RESULT ${venue} ${op}: ${r.ok ? 'PASS' : 'FAIL'} cu=${r.unitsConsumed} signing=${built.signing ?? 'wallet'} programs=${r.programs.join(',')} logs=${r.logSummary.join(' / ') || '(no Instruction logs)'}${r.ok ? '' : ` err=${JSON.stringify(r.err)}`}`,
  );
  expect(r.err).toBeNull();
  expect(r.unitsConsumed).toBeGreaterThan(0);
  return r;
}
const tpslFor = (side: 'long' | 'short', mark: number, liquidation: number | null) => {
  const liq =
    liquidation && liquidation > 0 ? liquidation : side === 'long' ? mark * 0.5 : mark * 1.5;
  return {
    takeProfit: side === 'long' ? mark * 1.25 : mark * 0.75,
    stopLoss: (mark + liq) / 2,
  };
};
async function funded(owners: string[], usdc: number) {
  const bal = await fa.walletBalances(owners);
  return owners.filter((o) => (bal.get(o)?.usdc ?? 0) >= usdc && (bal.get(o)?.sol ?? 0) >= 0.02);
}

describe.skipIf(process.env.LIVE !== '1')('funded mainnet simulation, no signatures', () => {
  it('Phoenix: open, reduce-only close and TP/SL for a registered, funded trader', async (t) => {
    const traders = await once('ph', () => fa.phoenixTraders('SOL', 150));
    for (const owner of traders) {
      const state = await phoenix.onboarding(owner);
      if (!state.canOpen) continue;
      const p = (await phoenix.positions(owner)).find((x) => x.market === 'SOL');
      if (!p) continue;
      console.info(`ACCOUNT phoenix ${owner} SOL ${p.side} sub${p.subaccountIndex}`);
      const sub = { subaccountIndex: p.subaccountIndex };
      await simulated(
        'phoenix',
        'open',
        await retry(() =>
          phoenix.buildOpen({ owner, market: 'SOL', side: p.side, usd: 30, leverage: 2, ...sub }),
        ),
      );
      await simulated(
        'phoenix',
        'close',
        await retry(() => phoenix.buildClose({ owner, market: 'SOL', ...sub })),
      );
      await simulated(
        'phoenix',
        'tpsl',
        await retry(() =>
          phoenix.buildTpsl({
            owner,
            market: 'SOL',
            ...sub,
            ...tpslFor(p.side, p.markPrice!, null),
          }),
        ),
      );
      return;
    }
    blocked(t, 'phoenix: no registered trader with a SOL position among recent public fills');
  }, 300_000);

  it('Jupiter Perps: co-signed open, close and TP/SL simulate as built', async (t) => {
    const openers = await funded(await once('gm150', () => fa.gmtradeOwners(150)), 31);
    if (!openers[0]) return blocked(t, 'jupperps: no public wallet with 31 USDC and SOL found');
    console.info(`ACCOUNT jupperps-open ${openers[0]}`);
    const opened = await jupiter.buildOpen({
      owner: openers[0],
      market: 'SOL',
      side: 'long',
      usd: 30,
      leverage: 2,
    });
    expect('signing' in opened && opened.signing).toBe('cosigned');
    await simulated('jupperps', 'open', opened as Built);
    for (const owner of await once('jup', () => fa.recentSigners(jupiter.PROGRAM, 200))) {
      const p = (await jupiter.positions(owner)).find((x) => (x.sizeUsd ?? 0) > 0);
      if (!p) continue;
      console.info(`ACCOUNT jupperps ${owner} ${p.market} ${p.side} ${p.positionPubkey}`);
      await simulated(
        'jupperps',
        'close',
        (await retry(() =>
          jupiter.buildClose({ owner, market: p.market, position: p.positionPubkey }),
        )) as Built,
      );
      await simulated(
        'jupperps',
        'tpsl',
        (await jupiter.buildTpsl({
          owner,
          market: p.market,
          position: p.positionPubkey,
          ...tpslFor(p.side as 'long' | 'short', p.markPrice!, p.liquidationPrice),
        })) as Built,
      );
      return;
    }
    blocked(t, 'jupperps: no recent signer with an open position');
  }, 300_000);

  it('GMTrade: keeper-order open, close and TP/SL for real positions', async (t) => {
    const owners = await once('gm150', () => fa.gmtradeOwners(150));
    const openers = await funded(owners, 31);
    if (!openers[0]) return blocked(t, 'gmtrade: no position owner with 31 USDC in the wallet');
    console.info(`ACCOUNT gmtrade-open ${openers[0]}`);
    await simulated(
      'gmtrade',
      'open',
      await retry(() =>
        gmtrade.buildOpen({ owner: openers[0], market: 'SOL', side: 'long', usd: 30, leverage: 2 }),
      ),
    );
    for (const owner of openers.length ? [...openers, ...owners] : owners) {
      const p = (await gmtrade.positions(owner)).find((x) => x.markPrice != null);
      if (!p) continue;
      console.info(`ACCOUNT gmtrade ${owner} ${p.pool} ${p.side} ${p.position}`);
      await simulated(
        'gmtrade',
        'close',
        await retry(() => gmtrade.buildClose({ owner, market: p.market, position: p.position })),
      );
      await simulated(
        'gmtrade',
        'tpsl',
        await retry(() =>
          gmtrade.buildTpsl({
            owner,
            market: p.market,
            position: p.position,
            ...tpslFor(p.side, p.markPrice!, p.liquidationPrice),
          }),
        ),
      );
      return;
    }
    blocked(t, 'gmtrade: no position with a fresh reference price');
  }, 400_000);

  it('Velocity: place-and-take open/close and trigger TP/SL for a funded DLOB maker', async (t) => {
    for (const owner of await once('ve', () => fa.velocityOwners(0))) {
      const state = await velocity.accountState(owner).catch(() => null);
      if (!state?.initialized || !(state.collateralUsd > 0)) continue;
      const p = (await velocity.positions(owner)).find((x) => x.market === 'SOL');
      if (!p) continue;
      console.info(`ACCOUNT velocity ${owner} SOL ${p.side}`);
      const side = p.side as 'long' | 'short';
      await simulated(
        'velocity',
        'open',
        await retry(() => velocity.buildOpen({ owner, market: 'SOL', side, usd: 30, leverage: 2 })),
      );
      await simulated(
        'velocity',
        'close',
        await retry(() => velocity.buildClose({ owner, market: 'SOL' })),
      );
      await simulated(
        'velocity',
        'tpsl',
        await retry(async () =>
          velocity.buildTpsl({
            owner,
            market: 'SOL',
            ...tpslFor(side, await velocity.price('SOL'), null),
          }),
        ),
      );
      return;
    }
    blocked(t, 'velocity: no funded DLOB maker with a SOL position');
  }, 400_000);

  it('Adrena: real positions read; builds need a fresh oracle', async (t) => {
    const owners = await once('ad', () => fa.adrenaOwners(20));
    expect(owners.length).toBeGreaterThan(0);
    const positions = await adrena.positions(owners[0]!);
    expect(positions.length).toBeGreaterThan(0);
    const oracle = await adrena.oracleState();
    console.info(
      `ACCOUNT adrena ${owners[0]} ${positions[0]!.market} ${positions[0]!.side}; oracle cache updated ${oracle.updatedAt}`,
    );
    if (!oracle.fresh)
      return blocked(
        t,
        `adrena: on-chain oracle cache last updated ${oracle.updatedAt}; open/close/TP-SL cannot build`,
      );
    const p = positions[0]!;
    await simulated(
      'adrena',
      'close',
      await retry(() =>
        adrena.buildClose({ owner: owners[0]!, market: p.market, position: p.position }),
      ),
    );
  }, 300_000);

  it('onboarding builds: Phoenix registration (venue co-signed) and USDC deposit', async (t) => {
    const gm = await funded(await once('gm150', () => fa.gmtradeOwners(150)), 6);
    let registered = false;
    for (const owner of gm) {
      if ((await phoenix.onboarding(owner)).state !== 'needs_registration') continue;
      const steps = await onboarding('phoenix', owner);
      expect(steps.needs).toBe('onboarding');
      expect(steps.steps.find((s) => s.id === 'register')?.build?.path).toBe(
        '/perps/phoenix/onboarding/register',
      );
      console.info(`ACCOUNT phoenix-register ${owner}`);
      const r = await phoenix.buildRegister(owner);
      expect(r.coSigners.length).toBe(1);
      await simulated('phoenix', 'register', r);
      registered = true;
      break;
    }
    const traders = await funded(await once('ph', () => fa.phoenixTraders('SOL', 150)), 5);
    for (const owner of traders) {
      if ((await phoenix.onboarding(owner)).state === 'needs_registration') continue;
      console.info(`ACCOUNT phoenix-deposit ${owner}`);
      await simulated(
        'phoenix',
        'deposit',
        await retry(() => phoenix.buildDeposit({ owner, usdc: 5 })),
      );
      if (!registered) blocked(t, 'phoenix: no unregistered funded wallet found for registration');
      return;
    }
    blocked(t, 'phoenix: no registered trader holding 5 USDC in the wallet');
  }, 400_000);

  it('onboarding builds: Velocity initialize+deposit and deposit (USDT)', async (t) => {
    const lb = await publicJson<{ data: { address: string }[] }>(
      `${pacifica.API}/leaderboard?limit=100`,
    );
    const candidates = [
      ...(await once('ve', () => fa.velocityOwners(0))),
      ...lb.data.map((r) => r.address),
    ];
    const bal = await fa.walletBalances(candidates);
    const usdt = candidates.filter(
      (o) => (bal.get(o)?.usdt ?? 0) >= 5 && (bal.get(o)?.sol ?? 0) >= 0.05,
    );
    const done = new Set<string>();
    for (const owner of usdt) {
      const st = await retry(() => velocity.accountState(owner));
      const step = st.initialized ? 'deposit' : 'initialize_and_deposit';
      if (done.has(step)) continue;
      console.info(`ACCOUNT velocity-${step} ${owner}`);
      const r = await retry(() => velocity.buildOnboardDeposit({ owner, usdt: 5 }));
      expect(r.step).toBe(step);
      await simulated('velocity', step, r);
      done.add(step);
      if (done.size === 2) return;
    }
    blocked(t, `velocity: only ${[...done].join(',') || 'no'} onboarding path had a USDT holder`);
  }, 400_000);

  it('message venues: GET-only account reads of real public accounts and payload schemas', async (t) => {
    // Pacifica: the public leaderboard's top account.
    const lb = await publicJson<{ data: { address: string }[] }>(
      `${pacifica.API}/leaderboard?limit=10`,
    );
    const pAccount = lb.data[0]!.address;
    const pa = await pacificaAccount(pAccount);
    expect(pa.exists).toBe(true);
    const pPositions = await pacifica.positions(pAccount);
    console.info(
      `ACCOUNT pacifica ${pAccount} balance=${pa.balance} positions=${pPositions.length}`,
    );
    const open = await pacifica.buildOpen({
      owner: pAccount,
      market: 'SOL',
      side: 'long',
      usd: 30,
      leverage: 2,
    });
    const message = JSON.parse(Buffer.from(open.message, 'base64').toString('utf8'));
    expect(message).toMatchObject({ type: 'create_market_order', expiry_window: 30_000 });
    expect(Object.keys(message)).toEqual(['data', 'expiry_window', 'timestamp', 'type']);
    expect(open.payload).toMatchObject({
      account: pAccount,
      symbol: 'SOL',
      side: 'bid',
      reduce_only: false,
    });
    expect(typeof open.payload.slippage_percent).toBe('string');
    expect(String(open.payload.client_order_id)).toMatch(/^[0-9a-f-]{36}$/);
    const pp = pPositions[0];
    if (pp) {
      const close = await pacifica.buildClose({ owner: pAccount, market: pp.market });
      expect(close.payload).toMatchObject({
        reduce_only: true,
        side: pp.side === 'long' ? 'ask' : 'bid',
      });
      console.info(
        `RESULT pacifica payloads: open+close PASS (unsigned message; submission never called)`,
      );
    }
    // Bullet: a public vault's leader account from the vault directory.
    const vaults = await publicJson<{ items: { leader: string; address: string }[] }>(
      `${bullet.API}/api/v1/vaults`,
    );
    const ba = await bulletAccount(vaults.items[0]!.leader);
    expect(ba.exists).toBe(true);
    expect(Array.isArray(await bullet.positions(vaults.items[0]!.leader))).toBe(true);
    console.info(`ACCOUNT bullet ${vaults.items[0]!.leader} walletBalance=${ba.balance}`);
    const bOpen = await bullet.buildOpen({
      owner: vaults.items[0]!.leader,
      market: 'SOL',
      side: 'long',
      usd: 30,
      leverage: 2,
    });
    expect(bOpen.signing).toBe('message');
    // Bulk: an address with no Bulk account reads as "not found", never as a fake account.
    const none = await bulkAccount(pAccount);
    expect(none.exists).toBe(false);
    expect(await bulk.positions(pAccount)).toEqual([]);
    const kOpen = await bulk.buildOpen({
      owner: pAccount,
      market: 'SOL',
      side: 'long',
      usd: 30,
      leverage: 2,
    });
    expect(kOpen.signing).toBe('message');
    blocked(
      t,
      'bulk: no public Bulk account address is published; close/TP-SL payloads and account balance read untested on a real account',
    );
  }, 300_000);
});
