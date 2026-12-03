/**
 * One XORR Markets lifecycle on a LOCAL FORK, through the server's own devnet builder.
 *
 *   keeper creates a market (+liquidity) -> a throwaway trader buys YES (and a little NO) through
 *   pmamm.buildTrade({ cluster: 'devnet' }) and the server's sendTrade -> a throwaway LP deposits and
 *   withdraws -> a non-XORR market is refused by the same builder -> expiry -> keeper resolveOne from
 *   exact-time Pyth -> the trader claims through pmamm.buildClaim -> xorr.stats / xorrMarkets read the fork.
 *
 * Run from server/ with the variables xorrpad's tools/localfork/start.sh prints (XORR_LOCALFORK=1,
 * XORR_LOCALFORK_DIR, XORR_LOCALFORK_GENESIS, SOLANA_RPC/KEEPER_RPC on 127.0.0.1):
 *   npx tsx keeper/fork-cycle.mjs [--out ../docs/proof/xorr-markets-fork.json]
 *
 * Refuses anything but a guarded loopback fork. Trader and LP keys exist only in this process. The keeper key and the
 * fork's mint authority stay in $XORR_LOCALFORK_DIR and are never printed. Without PYTH_API_KEY the keeper cannot
 * observe a creation price, so no oracle market is made: the run proves the trade path on a market whose name says it
 * has no oracle, and records resolution and claim as "Setup required: PYTH_API_KEY". Nothing is faked.
 */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile, access, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ComputeBudgetProgram,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { connectionFor, forkConfig, guard, MINT, PROGRAM } from './guards.mjs';
import { CREATOR_FILE, ensureDirectories } from './paths.mjs';
import { ensureFunding } from './fund.mjs';
import { signingContext } from './chain.mjs';
import { createRecurring } from './run.mjs';
import { resolveOne } from './resolve.mjs';
import { TEMPLATES, depositAmount } from './markets.mjs';
import { scanMarketHistory } from './stats.mjs';
import * as pmamm from '../src/venues/predict/pmamm.ts';
import * as xorr from '../src/venues/predict/xorr.ts';
import { sendTrade, signedTradeSignature } from '../src/trade/sender.ts';

const fork = forkConfig();
if (!fork) {
  console.error('fork-cycle runs only on a local fork: set XORR_LOCALFORK=1 and the fork variables');
  process.exit(1);
}
const HERE = dirname(fileURLToPath(import.meta.url));
const outArg = process.argv.indexOf('--out');
const OUT = resolve(outArg > 0 ? process.argv[outArg + 1] : join(HERE, '../../docs/proof/xorr-markets-fork.json'));
const mint = new PublicKey(MINT);
const conn = connectionFor();
await guard(conn);

const proof = {
  title: 'XORR Markets lifecycle on a local fork, through the server devnet builder',
  startedAt: new Date().toISOString(),
  network: {
    kind: 'solana-test-validator local fork (pm-AMM program cloned from devnet, mUSDC mint with a local mint authority)',
    rpc: fork.rpc,
    genesis: fork.genesis,
    program: PROGRAM,
    collateralMint: MINT,
    solanaCoreVersion: (await conn.getVersion())['solana-core'],
  },
  pyth: process.env.PYTH_API_KEY ? 'PYTH_API_KEY set' : 'Setup required: PYTH_API_KEY',
  steps: [],
  blocked: [],
};
const step = (name, data) => {
  proof.steps.push({ step: name, at: new Date().toISOString(), ...data });
  console.log(`STEP ${name}${data.signature ? ' ' + data.signature : ''}`);
};
const raw = async (owner, m = mint) => {
  const info = await conn.getAccountInfo(getAssociatedTokenAddressSync(m, owner, true));
  return info ? info.data.readBigUInt64LE(64).toString() : '0';
};
async function balances(owner, market) {
  const row = { sol: (await conn.getBalance(owner)) / LAMPORTS_PER_SOL, musdcRaw: await raw(owner) };
  if (market) {
    row.yesRaw = await raw(owner, market.yesMint);
    row.noRaw = await raw(owner, market.noMint);
  }
  return row;
}
async function confirmed(signature) {
  for (let n = 0; n < 60; n++) {
    const s = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
    if (s?.err) throw new Error(`fork transaction failed: ${JSON.stringify(s.err)}`);
    if (s && ['confirmed', 'finalized'].includes(s.confirmationStatus)) return signature;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`fork confirmation pending: ${signature}`);
}
async function sendLegacy(payer, instructions, signers = [payer]) {
  await guard(conn);
  const latest = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1400000 }),
    ...instructions,
  );
  tx.sign(...signers);
  return confirmed(await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false }));
}
async function airdrop(owner, sol) {
  return confirmed(await conn.requestAirdrop(owner, sol * LAMPORTS_PER_SOL));
}
async function loadForkKey(file) {
  // The fork's throwaway mint authority; read to sign mints on the fork only, never printed.
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(file, 'utf8'))));
}
/** The server's own path: buildTrade/buildClaim (cluster devnet) -> sign locally -> the server's sendTrade. */
async function serverOrder(name, wallet, build) {
  const prepared = await build();
  if (prepared.cluster !== 'devnet') throw new Error('builder did not return a devnet order');
  const tx = VersionedTransaction.deserialize(Buffer.from(prepared.transaction, 'base64'));
  tx.sign([wallet]);
  await guard(conn);
  const signed = tx.serialize();
  const signature = signedTradeSignature(signed, prepared);
  let receipt;
  try {
    receipt = await sendTrade({ conn: await pmamm.devnetConnection(), signed, prepared });
  } catch (error) {
    const recorded = await conn.getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }).catch(() => null);
    const checked = await conn.simulateTransaction(tx, { commitment: 'confirmed', sigVerify: true }).catch(() => null);
    step('unconfirmed-or-failed-order', { name, signature, computeLimit: prepared.computeUnits,
      signedSimulation: checked ? { slot: checked.context.slot, err: checked.value.err, logs: checked.value.logs } : null,
      slot: recorded?.slot ?? null, error: recorded?.meta?.err ?? error.message,
      logs: recorded?.meta?.logMessages ?? [] });
    throw error;
  }
  return {
    signature: receipt.signature,
    slot: receipt.slot,
    timeToLandedMs: receipt.timeToLandedMs,
    transport: receipt.transport,
    priorityFeeLamports: receipt.priorityFeeLamports,
    computeUnits: prepared.computeUnits,
    quote: prepared.quote ?? null,
    minOutputRaw: prepared.minOutputRaw ?? null,
    cluster: prepared.cluster,
    name,
  };
}

try {
  // 1. Keeper creator on the fork (key under $XORR_LOCALFORK_DIR/xorr-keeper/, only the public key is printed).
  await ensureDirectories();
  const exists = await access(CREATOR_FILE).then(() => true, () => false);
  if (!exists) {
    const r = spawnSync(process.execPath, [join(HERE, 'keygen.mjs')], { env: process.env, encoding: 'utf8' });
    if (r.status !== 0) throw new Error('fork keeper keygen failed');
  }
  const creator = new PublicKey(JSON.parse(await readFile(CREATOR_FILE, 'utf8')).publicKey);
  const authority = await loadForkKey(join(fork.dir, 'keys', 'mint-authority.json'));
  const mintInfo = await conn.getParsedAccountInfo(mint);
  if (mintInfo.value?.data?.parsed?.info?.mintAuthority !== authority.publicKey.toBase58())
    throw new Error('Setup required: the fork mUSDC mint authority must be keys/mint-authority.json (start.sh)');
  const trader = Keypair.generate(),
    lp = Keypair.generate();
  proof.wallets = {
    keeperCreator: creator.toBase58(),
    trader: trader.publicKey.toBase58(),
    lp: lp.publicKey.toBase58(),
    note: 'Trader and LP are throwaway keys held only in this process; the keeper key stays in XORR_LOCALFORK_DIR.',
  };

  // 2. Fund everyone on the fork itself: SOL from the fork faucet, mUSDC from the fork's local mint authority.
  const { human, raw: depositRaw } = depositAmount();
  const fundSignatures = {};
  for (const [label, owner, sol, musdc] of [
    ['keeper', creator, 2, depositRaw + 10_000_000n],
    ['trader', trader.publicKey, 2, 100_000_000n],
    ['lp', lp.publicKey, 2, 50_000_000n],
  ]) {
    fundSignatures[`${label}Airdrop`] = await airdrop(owner, sol);
    fundSignatures[`${label}Mint`] = await sendLegacy(authority, [
      createAssociatedTokenAccountIdempotentInstruction(
        authority.publicKey,
        getAssociatedTokenAddressSync(mint, owner),
        owner,
        mint,
      ),
      createMintToInstruction(mint, getAssociatedTokenAddressSync(mint, owner), authority.publicKey, musdc),
    ]);
  }
  const funding = await ensureFunding({ depositUsdc: human });
  step('fund', { signatures: fundSignatures, keeperFunding: { lamports: funding.lamports, musdc: funding.musdc } });

  // 3. Keeper creates the market and deposits liquidity.
  const context = { ...(await signingContext(conn)), connection: conn };
  const endTs = Math.floor(Date.now() / 1000) + 330; // program minimum is 300 s, plus time to build and confirm
  let record, oracleMarket;
  if (process.env.PYTH_API_KEY) {
    oracleMarket = true;
    record = await createRecurring(context, TEMPLATES.find((t) => t.symbol === 'SOL' && t.periodSeconds === 3600), endTs);
  } else {
    oracleMarket = false;
    proof.blocked.push(
      'Oracle market creation: Setup required: PYTH_API_KEY. The keeper strikes every XORR template from a signed Pyth price; without it this run creates a trade-path market whose name says it has no oracle.',
    );
    const marketId = (Date.now() % 2 ** 40) + 1;
    const created = await context.create({
      marketId,
      endTs,
      name: 'XORR fork trade-path test, no oracle',
      depositRaw,
    });
    record = { market: created.market, marketId, endTs, question: 'XORR fork trade-path test, no oracle', createSignature: created.signature };
  }
  const marketKey = new PublicKey(record.market);
  let market = await context.client.fetchMarket(marketKey);
  step('create', {
    signature: record.createSignature,
    market: record.market,
    question: record.question,
    endTs,
    oracleMarket,
    depositRaw: depositRaw.toString(),
    authority: market.authority.toBase58(),
    collateralMint: market.collateralMint.toBase58(),
  });

  // 4. Trader buys YES (and a little NO, so whichever side wins has a claim) through the server's devnet builder.
  const traderBefore = await balances(trader.publicKey, market);
  const buyYes = await serverOrder('buy YES 10 mUSDC', trader, () =>
    pmamm.buildTrade({
      owner: trader.publicKey.toBase58(),
      market: record.market,
      action: 'buy',
      side: 'yes',
      amount: '10',
      slippageBps: 100,
      cluster: 'devnet',
    }),
  );
  const afterYes = await balances(trader.publicKey, market);
  step('trade-yes', { ...buyYes, balanceBefore: traderBefore, balanceAfter: afterYes });
  const buyNo = await serverOrder('buy NO 2 mUSDC', trader, () =>
    pmamm.buildTrade({
      owner: trader.publicKey.toBase58(),
      market: record.market,
      action: 'buy',
      side: 'no',
      amount: '2',
      slippageBps: 100,
      cluster: 'devnet',
    }),
  );
  step('trade-no', { ...buyNo, balanceBefore: afterYes, balanceAfter: await balances(trader.publicKey, market) });

  const holdings = (await pmamm.positions(trader.publicKey.toBase58(), 'devnet')).find(row => row.market === record.market);
  if (!holdings || BigInt(holdings.yesRaw) <= 0n || BigInt(holdings.noRaw) <= 0n)
    throw new Error('The venue position book did not return both purchased outcomes');
  step('holdings', { market: record.market, owner: holdings.owner, yesRaw: holdings.yesRaw,
    noRaw: holdings.noRaw, claimableUsdcRaw: holdings.claimableUsdcRaw });

  // 5. The throwaway LP signs the same product builders exposed in the trade API.
  const lpBefore = await balances(lp.publicKey, market);
  const liquidity = (action, amount) => serverOrder(action, lp, () => pmamm.buildLiquidity({
    owner: lp.publicKey.toBase58(), market: marketKey.toBase58(), cluster: 'devnet', action, amount,
  }));
  const lpDeposit = (await liquidity('lp-deposit', '20')).signature;
  const position = await context.client.fetchLpPosition(marketKey, lp.publicKey);
  const lpMid = await balances(lp.publicKey, market);
  step('lp-deposit', { signature: lpDeposit, sharesRaw: position.shares.toString(), balanceBefore: lpBefore, balanceAfter: lpMid });
  const lpWithdraw = (await liquidity('lp-withdraw', '1')).signature;
  const lpAfter = await balances(lp.publicKey, market);
  const left = await context.client.fetchLpPosition(marketKey, lp.publicKey);
  step('lp-withdraw', {
    signature: lpWithdraw,
    sharesBurnedRaw: position.shares.toString(),
    sharesLeftRaw: left ? left.shares.toString() : '0',
    balanceBefore: lpMid,
    balanceAfter: lpAfter,
    note: 'Withdrawal pays the LP its share of the pool as outcome tokens (and collateral when the pool holds any).',
  });
  const pair = BigInt(lpAfter.yesRaw) < BigInt(lpAfter.noRaw) ? lpAfter.yesRaw : lpAfter.noRaw;
  if (BigInt(pair) > 0n) {
    const redeem = (await liquidity('redeem-pair', (Number(pair) / 1e6).toFixed(6))).signature;
    step('lp-redeem-pair', {
      signature: redeem,
      pairsRaw: pair,
      balanceBefore: lpAfter,
      balanceAfter: await balances(lp.publicKey, market),
      note: 'One YES plus one NO redeem for one mUSDC before resolution.',
    });
  }

  // 6. The same builder refuses a mUSDC market that the XORR keeper did not create.
  const foreignId = (Date.now() % 2 ** 40) + 7;
  const foreign = context.client.marketPda(foreignId);
  const foreignSig = await sendLegacy(lp, [
    await context.client.ix.initializeMarket({
      authority: lp.publicKey,
      marketId: foreignId,
      endTs,
      name: 'Not an XORR market',
      initialPriceBps: 5000,
    }),
  ]);
  let refusal = null;
  try {
    await pmamm.buildTrade({
      owner: trader.publicKey.toBase58(),
      market: foreign.toBase58(),
      action: 'buy',
      side: 'yes',
      amount: '1',
      slippageBps: 100,
      cluster: 'devnet',
    });
  } catch (e) {
    refusal = e.message;
  }
  if (refusal !== 'Devnet trading is limited to XORR Markets')
    throw new Error(`devnet builder did not refuse a foreign market: ${refusal}`);
  step('refuse-foreign', { signature: foreignSig, market: foreign.toBase58(), authority: lp.publicKey.toBase58(), refusal });

  // 7. Expiry, then keeper resolution from exact-time Pyth evidence, then the trader's claim.
  if (oracleMarket) {
    while (Math.floor(Date.now() / 1000) < endTs + 2) await new Promise((r) => setTimeout(r, 5000));
    let evidence = null;
    for (let n = 0; n < 20 && !evidence; n++) {
      evidence = await resolveOne(context, record);
      if (!evidence) await new Promise((r) => setTimeout(r, 30000));
    }
    if (!evidence) throw new Error('UNRESOLVED: exact-time Pyth observation unavailable within 10 minutes');
    market = await context.client.fetchMarket(marketKey);
    step('resolve', {
      signature: evidence.resolveSignature,
      outcome: evidence.outcome,
      strike: evidence.strike,
      pythPrice: evidence.price,
      pythConfidence: evidence.confidence,
      publishTime: evidence.publishTime,
      feedId: evidence.feedId,
      sourceUrl: evidence.sourceUrl,
      winningSide: market.winningSide,
    });
    const beforeClaim = await balances(trader.publicKey, market);
    const claim = await serverOrder('claim', trader, () =>
      pmamm.buildClaim({ owner: trader.publicKey.toBase58(), market: record.market, cluster: 'devnet' }),
    );
    step('claim', { ...claim, balanceBefore: beforeClaim, balanceAfter: await balances(trader.publicKey, market) });
  } else {
    proof.blocked.push('Resolution and claim: Setup required: PYTH_API_KEY (keeper resolveOne needs the exact-time signed Hermes update).');
    market = await context.client.fetchMarket(marketKey);
  }

  // 8. Reads the app uses, on the fork: /predict/ours and /predict/stats (template markets), plus the same chain
  //    history parser over this run's market.
  const ours = await xorr.xorrMarkets('devnet', true);
  const stats = await xorr.stats('devnet');
  const history = await scanMarketHistory([{ market: record.market }], conn, { cluster: 'devnet', collateralMint: MINT });
  step('reads', {
    ours: { creator: ours.creator, markets: ours.markets.map((m) => ({ market: m.market, name: m.name, tradable: m.tradable, resolved: m.resolved, winner: m.winner, yesCents: m.yesCents })) },
    stats: {
      complete: stats.complete,
      markets: stats.markets,
      uniqueTraderWallets: stats.uniqueTraderWallets,
      swaps: stats.swaps,
      volumeUsdc: stats.volumeUsdc,
      creatorFeesUsdc: stats.creatorFeesUsdc,
      units: stats.units,
    },
    thisMarketHistory: {
      complete: history.complete,
      uniqueTraderWallets: history.uniqueTraderWallets,
      swaps: history.swaps,
      volumeUsdc: history.volumeUsdc,
      creatorFeesUsdc: history.creatorFeesUsdc,
      perMarket: history.perMarket,
    },
    marketState: {
      resolved: market.resolved,
      winningSide: market.winningSide,
      endTs: market.endTs.toNumber(),
    },
  });
  proof.result = proof.blocked.length ? 'partial: see blocked' : 'complete lifecycle';
} catch (e) {
  proof.error = e.message;
  proof.result = 'failed';
  process.exitCode = 1;
} finally {
  proof.finishedAt = new Date().toISOString();
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(proof, null, 2) + '\n');
  console.log(`RESULT ${proof.result}${proof.error ? ': ' + proof.error : ''} -> ${OUT}`);
  process.exit(process.exitCode ?? 0);
}
