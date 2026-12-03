/** Port of xorrpad/desk/main/chains/pmamm.mjs; reads and ix builders only. */
import { createRequire } from 'node:module';
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import type { MarketAccount, SwapDirection } from '@pm-amm/sdk';
import { assertUnsigned, mainnetConnection } from '../perps/shared.js';
import { prepareTrade } from '../../trade/pipeline.js';
import { connectionFor, guard, MINT } from '../../../keeper/guards.mjs';
import { publicCreator } from '../../../keeper/paths.mjs';
import { marketState, minOutput, quoteSwap } from './pmamm-math.js';
import { keptRead } from './keptRead.js';
import {
  PredictionError,
  USDC,
  address,
  platformFee,
  prepare,
  rawAmount,
  walletKey,
  type TradeInput,
} from './shared.js';

// SDK's Node ESM entry imports CJS Anchor named exports; use its documented CJS entry.
const { PmAmmClient, PROTOCOL_DAO } = createRequire(import.meta.url)(
  '@pm-amm/sdk',
) as typeof import('@pm-amm/sdk');
export const PROGRAM = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
export const COLLATERAL = USDC;
/**
 * XORR Markets on devnet (2026-11-29): the keeper's own pm-AMM markets in test mUSDC. `devnet` is accepted ONLY for a
 * market whose authority is the XORR keeper creator and whose collateral is mUSDC, read and simulated on the keeper's
 * guarded connection (devnet genesis, or the configured loopback fork). Every other market stays mainnet USDC.
 */
export type PmammCluster = 'mainnet-beta' | 'devnet';
export const DEVNET_COLLATERAL = new PublicKey(MINT);
/** The keeper's guarded devnet (or local fork) connection, for reading, simulating and sending devnet orders. */
export async function devnetConnection() {
  const connection = connectionFor();
  await guard(connection);
  return connection;
}
async function context(cluster: PmammCluster = 'mainnet-beta') {
  if (cluster === 'devnet') {
    const connection = await devnetConnection();
    return {
      cluster,
      connection,
      collateral: DEVNET_COLLATERAL,
      client: PmAmmClient.readOnly(connection, PROGRAM, DEVNET_COLLATERAL),
    };
  }
  const connection = await mainnetConnection('PMAMM_RPC');
  return {
    cluster,
    connection,
    collateral: COLLATERAL,
    client: PmAmmClient.readOnly(connection, PROGRAM, COLLATERAL),
  };
}
async function account(market: string, cluster: PmammCluster = 'mainnet-beta') {
  const c = await context(cluster),
    pubkey = address(market);
  const info = await c.connection.getAccountInfo(pubkey);
  if (!info || !info.owner.equals(PROGRAM))
    throw new PredictionError('pm-AMM market not found or not program-owned');
  const value = c.client.program.coder.accounts.decode<MarketAccount>('market', info.data);
  if (!value.collateralMint.equals(c.collateral))
    throw new PredictionError(
      cluster === 'devnet'
        ? 'Devnet trading is limited to XORR Markets in test mUSDC'
        : 'Market must use mainnet USDC',
    );
  if (cluster === 'devnet' && !value.authority.equals(address(await publicCreator())))
    throw new PredictionError('Devnet trading is limited to XORR Markets', 403);
  return { ...c, pubkey, account: value };
}
/** Simulated, unsigned bytes on the market's own cluster. Devnet never takes a priority fee or Sender tip. */
async function prepareOn(
  c: Awaited<ReturnType<typeof account>>,
  transaction: VersionedTransaction,
  owner: string,
) {
  if (c.cluster === 'mainnet-beta') return prepare(transaction, owner, 'PMAMM_RPC');
  assertUnsigned(transaction, owner);
  await guard(c.connection);
  const result = await prepareTrade({
    transaction,
    conn: c.connection,
    mainnet: false,
    fee: platformFee(),
    // The swap's numeric solve costs more when the curve has accrued between simulation and landing: on the fork a
    // NO buy simulated at ~220k CU ran out of a 1.2x limit (2026-11-29). Devnet takes no priority fee, so headroom
    // costs nothing.
    computeMargin: 2,
  });
  return {
    ...result,
    unsignedTx: result.transaction,
    signWith: owner,
    signing: 'external',
    cluster: 'devnet' as const,
  };
}
function describeMarket(publicKey: PublicKey, m: MarketAccount) {
  const state = marketState(m);
  return {
    market: publicKey.toBase58(),
    event: m.group.equals(PublicKey.default) ? publicKey.toBase58() : m.group.toBase58(),
    name: Buffer.from(m.name).toString('utf8').replace(/\0+$/, ''),
    // The program has no category field. Do not invent classification from a title.
    category: null,
    creator: m.authority.toBase58(),
    collateralMint: m.collateralMint.toBase58(),
    yesMint: m.yesMint.toBase58(),
    noMint: m.noMint.toBase58(),
    vault: m.vault.toBase58(),
    yesCents: state.price * 100,
    noCents: (1 - state.price) * 100,
    effectiveLiquidityUsdc: state.lEff / 1e6,
    endTs: m.endTs.toNumber(),
    resolved: m.resolved,
    winner: state.winner,
    tradable: !state.expired && !state.resolved && state.lEff > 0,
    cluster: 'mainnet-beta',
    observedAt: new Date().toISOString(),
  };
}
/**
 * Every pm-AMM market, from one program scan, answered from the last scan while the next one runs (2026-11-19), as
 * Triad's list is (`keptRead`). Each list request ran its own `getProgramAccounts` on the mainnet RPC; under the
 * 100-user load test the public endpoint refused a share of them and the list answered 502
 * (docs/v2/LOAD-TEST-2026-11-19.md). A market's own page (`market`) still reads its account fresh.
 */
// No fixed dataSize: retain newer extended market accounts (legacy desk used 443).
const marketScan = keptRead(async () => (await context()).client.fetchAllMarkets(), {
  fresh: 60_000,
  // As Triad's (2026-11-19): two hours usable, so a quiet spell never makes the next visitor wait on a cold scan.
  usable: 2 * 60 * 60_000,
});
/** Starts a scan in the background when the kept one is stale; the scheduler's Predict warm-up calls it. */
export function warmPmammScan(): void {
  marketScan.warm();
}
export async function markets(input: { includeClosed?: boolean; creator?: string } = {}) {
  const creator = input.creator ? address(input.creator) : undefined;
  const rows = (await marketScan.get()).filter(
    ({ account: m }) =>
      m.collateralMint.equals(COLLATERAL) && (!creator || m.authority.equals(creator)),
  );
  return rows
    .map(({ publicKey, account: m }) => describeMarket(publicKey, m))
    .filter((m) => input.includeClosed || m.tradable);
}
export async function market(id: string, cluster: PmammCluster = 'mainnet-beta') {
  const c = await account(id, cluster);
  return { ...describeMarket(c.pubkey, c.account), cluster };
}
export async function events(input: { includeClosed?: boolean; creator?: string } = {}) {
  const rows = await markets(input),
    grouped = new Map<string, typeof rows>();
  for (const m of rows) grouped.set(m.event, [...(grouped.get(m.event) ?? []), m]);
  const c = await context();
  return Promise.all(
    [...grouped].map(async ([eventId, markets]) => {
      const group =
        markets[0]!.market === eventId ? null : await c.client.fetchGroup(address(eventId));
      return {
        eventId,
        title: group
          ? Buffer.from(group.name).toString('utf8').replace(/\0+$/, '')
          : markets[0]!.name,
        category: null,
        markets,
      };
    }),
  );
}
export async function event(id: string) {
  const row = (await events({ includeClosed: true })).find((e) => e.eventId === id);
  if (!row) throw new PredictionError('pm-AMM event not found');
  return row;
}
export async function prices(id: string) {
  const m = await market(id);
  return {
    market: id,
    yesCents: m.yesCents,
    noCents: m.noCents,
    basis: 'Accrued curve spot, excluding fees and size impact',
    observedAt: m.observedAt,
  };
}
function quoted(m: MarketAccount, input: TradeInput, cluster: PmammCluster = 'mainnet-beta') {
  if (!['yes', 'no'].includes(input.side) || !['buy', 'sell'].includes(input.action))
    throw new PredictionError('Invalid side/action');
  const amount = Number(rawAmount(input.amount)),
    s = marketState(m);
  if (!(s.lEff > 0)) throw new PredictionError('Market has no liquidity', 409);
  if (s.resolved || s.expired) throw new PredictionError('Market is resolved or expired', 409);
  const direction: SwapDirection =
    input.action === 'buy'
      ? input.side === 'yes'
        ? 'usdcToYes'
        : 'usdcToNo'
      : input.side === 'yes'
        ? 'yesToUsdc'
        : 'noToUsdc';
  const q = quoteSwap(m, direction, amount);
  if (!Number.isSafeInteger(q.out) || q.out <= 0)
    throw new PredictionError('Trade produces no output');
  return {
    venue: 'pmamm',
    cluster,
    market: input.market,
    side: input.side,
    action: input.action,
    direction,
    amountInRaw: String(amount),
    amountOutRaw: String(q.out),
    feeRaw: String(q.fee),
    feeMint: m.collateralMint.toBase58(),
    inputUnit: input.action === 'buy' ? (cluster === 'devnet' ? 'micro-mUSDC' : 'micro-USDC') : 'micro-shares',
    outputUnit:
      input.action === 'buy' ? 'micro-shares' : cluster === 'devnet' ? 'micro-mUSDC' : 'micro-USDC',
    price: input.action === 'buy' ? amount / q.out : q.out / amount,
    platformFee: platformFee(),
    observedAt: new Date().toISOString(),
  };
}
export async function quote(input: TradeInput) {
  rawAmount(input.amount);
  return quoted((await account(input.market)).account, input);
}
const ata = (owner: PublicKey, mint: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
const createAta = (payer: PublicKey, mint: PublicKey, owner = payer) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, ata(owner, mint), owner, mint);
async function candidate(
  c: Awaited<ReturnType<typeof account>>,
  owner: PublicKey,
  instructions: TransactionInstruction[],
) {
  const latest = await c.connection.getLatestBlockhash('confirmed');
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: latest.blockhash,
      instructions,
    }).compileToV0Message(),
  );
}
export async function buildCandidate(input: TradeInput & { cluster?: PmammCluster }) {
  const cluster = input.cluster ?? 'mainnet-beta';
  const owner = address(walletKey(input.owner, 'PMAMM_TEST_OWNER')),
    c = await account(input.market, cluster);
  const q = quoted(c.account, input, cluster),
    bps = input.slippageBps ?? 100;
  if (!Number.isInteger(bps) || bps < 0 || bps > 1000)
    throw new PredictionError('slippageBps must be 0–1000');
  const minimum = minOutput(
    { out: Number(q.amountOutRaw), fee: Number(q.feeRaw), avgPrice: 0 },
    bps,
  );
  if (minimum <= 0) throw new PredictionError('Minimum output rounds to zero');
  const a = c.account,
    collateral = a.collateralMint;
  const instructions = [
    createAta(owner, collateral),
    createAta(owner, a.yesMint),
    createAta(owner, a.noMint),
    createAta(owner, collateral, PROTOCOL_DAO),
  ];
  if (!a.authority.equals(owner)) instructions.push(createAta(owner, collateral, a.authority));
  instructions.push(
    await c.client.ix.swap({
      signer: owner,
      market: c.pubkey,
      direction: q.direction,
      amountIn: Number(q.amountInRaw),
      minOutput: minimum,
      creatorAuthority: a.authority,
      collateralMint: collateral,
    }),
  );
  return {
    context: c,
    transaction: await candidate(c, owner, instructions),
    quote: q,
    minOutputRaw: String(minimum),
    slippageBps: bps,
  };
}
export async function buildTrade(input: TradeInput & { cluster?: PmammCluster }) {
  const { context: c, transaction, ...metadata } = await buildCandidate(input);
  return { ...(await prepareOn(c, transaction, input.owner!)), ...metadata };
}
export async function positions(owner: string, cluster: PmammCluster = 'mainnet-beta') {
  const wallet = address(walletKey(owner, 'PMAMM_TEST_OWNER')),
    c = await context(cluster);
  const creator = cluster === 'devnet' ? address(await publicCreator()) : null;
  const [rows, tokens, lps] = await Promise.all([
    c.client.fetchAllMarkets(),
    c.connection.getParsedTokenAccountsByOwner(wallet, { programId: TOKEN_PROGRAM_ID }),
    c.client.program.account.lpPosition.all([{ memcmp: { offset: 8, bytes: wallet.toBase58() } }]),
  ]);
  const lpByMarket = new Map(lps.map((p) => [p.account.market.toBase58(), p.account]));
  const balances = new Map<string, bigint>();
  for (const row of tokens.value) {
    const token = row.account.data.parsed.info;
    balances.set(token.mint, (balances.get(token.mint) ?? 0n) + BigInt(token.tokenAmount.amount));
  }
  return rows
    .filter(({ account: m }) => m.collateralMint.equals(c.collateral) && (!creator || m.authority.equals(creator)))
    .flatMap(({ publicKey, account: m }) => {
      const yes = balances.get(m.yesMint.toBase58()) ?? 0n,
        no = balances.get(m.noMint.toBase58()) ?? 0n;
      const lp = lpByMarket.get(publicKey.toBase58());
      if (!yes && !no && !lp) return [];
      return [
        {
          ...describeMarket(publicKey, m),
          cluster,
          owner,
          yesRaw: yes.toString(),
          noRaw: no.toString(),
          lpSharesRaw: lp?.shares.toString() ?? '0',
          claimableUsdcRaw: m.resolved
            ? (m.winningSide === 1 ? yes : m.winningSide === 2 ? no : 0n).toString()
            : '0',
        },
      ];
    });
}
export async function buildClaim(input: { owner: string; market: string; cluster?: PmammCluster }) {
  const owner = address(walletKey(input.owner, 'PMAMM_TEST_OWNER')),
    c = await account(input.market, input.cluster ?? 'mainnet-beta'),
    a = c.account;
  if (!a.resolved || ![1, 2].includes(a.winningSide))
    throw new PredictionError('Market is not resolved', 409);
  const balance = await c.connection.getTokenAccountBalance(
    ata(owner, a.winningSide === 1 ? a.yesMint : a.noMint),
  );
  if (BigInt(balance.value.amount) <= 0n)
    throw new PredictionError('Owner has no winning shares', 409);
  const tx = await candidate(c, owner, [
    createAta(owner, a.collateralMint),
    createAta(owner, a.yesMint),
    createAta(owner, a.noMint),
    await c.client.ix.claimWinnings({
      signer: owner,
      market: c.pubkey,
      amount: BigInt(balance.value.amount),
      collateralMint: a.collateralMint,
    }),
  ]);
  return {
    ...(await prepareOn(c, tx, input.owner)),
    market: input.market,
    claimFeeRaw: '0',
  };
}


export type LiquidityAction = 'lp-deposit' | 'lp-withdraw' | 'redeem-pair';

export async function buildLiquidity(input: {
  owner: string; market: string; cluster: PmammCluster; action: LiquidityAction; amount: string;
}) {
  const owner = address(walletKey(input.owner, 'PMAMM_TEST_OWNER'));
  const c = await account(input.market, input.cluster);
  const params = { signer: owner, market: c.pubkey };
  let ix: TransactionInstruction;
  let quantity: bigint;
  if (input.action === 'lp-withdraw') {
    const lp = await c.client.fetchLpPosition(c.pubkey, owner);
    quantity = BigInt(lp?.shares.toString() ?? '0');
    if (!quantity) throw new PredictionError('No LP shares to withdraw', 409);
    ix = await c.client.ix.withdrawLiquidity({ ...params, sharesToBurn: quantity });
  } else {
    quantity = rawAmount(input.amount);
    ix = input.action === 'lp-deposit'
      ? await c.client.ix.depositLiquidity({ ...params, amount: quantity })
      : await c.client.ix.redeemPair({ ...params, amount: quantity });
  }
  const tx = await candidate(c, owner, [
    createAta(owner, c.collateral), createAta(owner, c.account.yesMint), createAta(owner, c.account.noMint), ix,
  ]);
  return { ...(await prepareOn(c, tx, input.owner)), quote: { action: input.action, quantityRaw: quantity.toString() } };
}
