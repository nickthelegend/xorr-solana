/** Fresh Velocity deployment and USDT collateral. Never uses a Drift program/account. */
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import type { VelocityClient } from '@velocity-exchange/sdk';
import {
  mainnetConnection,
  prepareUnsigned,
  walletKey,
  slippage,
  triggers,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
  type AccountInput,
} from './shared.js';
import { publicJson, positive, bookQuote } from './public-api.js';
export const id = 'velocity',
  label = 'Velocity';
export const PROGRAM = new PublicKey('vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P');
const probe = PublicKey.default;

type Sdk = typeof import('@velocity-exchange/sdk');
/**
 * The Velocity SDK, loaded on first use rather than at import (2026-11-19).
 *
 * The SDK requires `@triton-one/yellowstone-grpc` at load, and that package ships native bindings for darwin and
 * linux-x64 only: there is no linux-arm64 build (checked on npm 2026-11-19). A top-level import therefore killed the
 * whole server at boot on any ARM Linux host, the Docker image on Apple Silicon included, before a single route
 * answered. Loaded here, a host without the binding still boots and every other venue works; Velocity's own calls fail
 * with this message, and the perps comparison lists Velocity as unavailable. The failure is cached: a missing binding
 * does not appear while the process runs.
 */
let sdk: Sdk | undefined;
let loading: Promise<Sdk> | undefined;
export function velocitySdk(load: () => Promise<unknown> = () => import('@velocity-exchange/sdk')): Promise<Sdk> {
  if (sdk) return Promise.resolve(sdk);
  loading ??= load().then(
    (m) => {
      const mod = m as Sdk & { default?: Sdk };
      sdk = mod.VelocityClient ? mod : mod.default;
      if (!sdk?.VelocityClient) throw new Error('the SDK loaded without VelocityClient');
      return sdk;
    },
    (e: unknown) => {
      const why = (e instanceof Error ? e.message : String(e)).split('\n')[0];
      throw new Error(`Velocity is unavailable on ${process.platform}-${process.arch}: ${why}`);
    },
  );
  return loading;
}
/** The loaded SDK, for code that runs only after `velocitySdk()` resolved: everything inside `usingClient`. */
function V(): Sdk {
  if (!sdk) throw new Error('Velocity SDK used before it loaded');
  return sdk;
}
async function usingClient<T>(
  owner: PublicKey,
  subaccountIndex: number,
  fn: (c: VelocityClient) => Promise<T>,
): Promise<T> {
  const { VelocityClient, BulkAccountLoader } = await velocitySdk();
  const connection = await mainnetConnection('VELOCITY_RPC');
  const cannotSign = async (): Promise<never> => {
    throw new Error('Velocity signing requires the user wallet');
  };
  const client = new VelocityClient({
    connection,
    wallet: { publicKey: owner, signTransaction: cannotSign, signAllTransactions: cannotSign },
    env: 'mainnet-beta',
    programID: PROGRAM,
    activeSubAccountId: subaccountIndex,
    skipLoadUsers: true,
    accountSubscription: {
      type: 'polling',
      accountLoader: new BulkAccountLoader(connection, 'confirmed', 0),
    },
  });
  try {
    if (!(await client.subscribe())) throw new Error('Live Velocity subscription unavailable');
    return await fn(client);
  } finally {
    await client.unsubscribe();
  }
}
const symbolOf = (m: ReturnType<VelocityClient['getPerpMarketAccounts']>[number]) =>
  V().decodeName(m.name).replace(/-PERP$/, '');
function marketOf(c: VelocityClient, market: string) {
  const m = c.getPerpMarketAccounts().find((m) => symbolOf(m) === market);
  if (!m) throw new Error('unknown Velocity market');
  return m;
}
function takerRate(c: VelocityClient, m: ReturnType<typeof marketOf>) {
  const f = c.getStateAccount().perpFeeStructure.feeTiers[0];
  if (!f) throw new Error('Live Velocity fee tier unavailable');
  return (
    (f.feeNumerator / f.feeDenominator + m.takerFeeAddonTenthBps / 100_000) *
    (1 + m.feeAdjustment / 100)
  );
}
export async function perpMarkets() {
  return usingClient(probe, 0, async (c) =>
    c.getPerpMarketAccounts().map((m) => ({
      market: symbolOf(m),
      name: V().decodeName(m.name),
      marketIndex: m.marketIndex,
      status: Object.keys(m.status)[0],
      markPrice: Number(c.getMMOracleDataForPerpMarket(m.marketIndex).price.toString()) / 1e6,
      maxLeverage: 10_000 / m.marginRatioInitial,
      takerFeeRate: takerRate(c, m),
      collateral: 'USDT',
    })),
  );
}
export async function price(market: string) {
  return usingClient(probe, 0, async (c) =>
    positive(
      Number(c.getMMOracleDataForPerpMarket(marketOf(c, market).marketIndex).price.toString()) /
        1e6,
    ),
  );
}
export async function funding(market: string) {
  return usingClient(probe, 0, async (c) => {
    const m = marketOf(c, market);
    return {
      market,
      kind: 'perp-funding',
      lastFundingRateRaw: m.lastFundingRate.toString(),
      fundingPeriodSeconds: m.marketStats.fundingPeriod.toNumber(),
      note: 'Raw SDK funding precision; not an opening fee or a normalized percentage.',
    };
  });
}
async function quoteWith(c: VelocityClient, input: OpenInput) {
  const m = marketOf(c, input.market);
  if (!V().isVariant(m.status, 'active')) throw new Error('Velocity market is not active');
  type Level = { price: string; size: string; sources: Record<string, string> };
  const book = await publicJson<{ slot: number; bids: Level[]; asks: Level[] }>(
    `https://dlob.velocity.exchange/l2?marketIndex=${m.marketIndex}&marketType=perp&depth=100&includeIndicative=false`,
  );
  const slot = await c.connection.getSlot('confirmed');
  if (!Number.isSafeInteger(book.slot) || slot - book.slot > 60 || book.slot - slot > 20)
    throw new Error('Live Velocity book stale');
  const firm = (ls: Level[]) =>
    ls
      .map(
        (l) =>
          [
            Number(l.price) / 1e6,
            (Number(l.sources.dlob ?? 0) + Number(l.sources.vamm ?? 0)) / 1e9,
          ] as const,
      )
      .filter((l) => l[1] > 0);
  return {
    ...bookQuote(input, {
      market: input.market,
      mark: Number(c.getMMOracleDataForPerpMarket(m.marketIndex).price.toString()) / 1e6,
      maxLeverage: 10_000 / m.marginRatioInitial,
      lot: m.orderStepSize.toNumber() / 1e9,
      minNotional:
        ((m.marketStats.minOrderSize.toNumber() / 1e9) *
          Number(c.getMMOracleDataForPerpMarket(m.marketIndex).price.toString())) /
        1e6,
      feeRate: takerRate(c, m),
      bids: firm(book.bids),
      asks: firm(book.asks),
    }),
    collateralNote:
      'USDT collateral. USD is a sizing budget; deposit USDT in Velocity first. No collateral swap is included.',
  };
}
export async function perpQuote(input: OpenInput) {
  return usingClient(probe, 0, (c) => quoteWith(c, input));
}
function index(input: AccountInput) {
  const n = input.subaccountIndex ?? 0;
  if (!Number.isInteger(n) || n < 0 || n > 255) throw new Error('invalid subaccount index');
  return n;
}
async function loadUser(c: VelocityClient, owner: PublicKey, subaccount: number) {
  const key = V().getUserAccountPublicKeySync(PROGRAM, owner, subaccount);
  if (!(await c.connection.getAccountInfo(key)))
    throw new Error(
      'Setup required: VELOCITY_ACCOUNT (initialize and deposit USDT at velocity.exchange)',
    );
  if (!(await c.addUser(subaccount))) throw new Error('Live Velocity user unavailable');
  const user = c.getUser(subaccount).getUserAccount();
  if (!user) throw new Error('Live Velocity user unavailable');
  return user;
}
export async function positions(owner: string, options: AccountInput = {}) {
  const authority = new PublicKey(walletKey(owner, 'VELOCITY_AUTHORITY')),
    subaccount = index(options);
  return usingClient(authority, subaccount, async (c) => {
    const key = V().getUserAccountPublicKeySync(PROGRAM, authority, subaccount);
    if (!(await c.connection.getAccountInfo(key))) return [];
    const user = await loadUser(c, authority, subaccount);
    return user.perpPositions
      .filter((p) => !p.baseAssetAmount.isZero())
      .map((p) => ({
        market: symbolOf(c.getPerpMarketAccount(p.marketIndex)!),
        subaccountIndex: subaccount,
        side: p.baseAssetAmount.isNeg() ? 'short' : 'long',
        baseUnits: Number(p.baseAssetAmount.abs().toString()) / 1e9,
        unrealizedPnlUsd: null,
      }));
  });
}
/** Place-and-take matching varies with the book between simulation and landing: 2.5× headroom. */
const MATCHING_COMPUTE_MARGIN = 2.5;
async function prepare(c: VelocityClient, owner: string, instructions: TransactionInstruction[]) {
  const luts = await c.fetchAllLookupTableAccounts();
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: new PublicKey(owner),
      instructions,
      recentBlockhash: (await c.connection.getLatestBlockhash()).blockhash,
    }).compileToV0Message(luts),
  );
  return prepareUnsigned(tx, owner, 'VELOCITY_RPC', { computeMargin: MATCHING_COMPUTE_MARGIN });
}
export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner ?? input.authority, 'VELOCITY_AUTHORITY'),
    subaccount = index(input);
  return usingClient(new PublicKey(owner), subaccount, async (c) => {
    await loadUser(c, new PublicKey(owner), subaccount);
    const q = await quoteWith(c, input),
      m = marketOf(c, input.market);
    const bound =
      (await price(input.market)) *
      (1 + ((input.side === 'long' ? 1 : -1) * slippage(input.slippageBps)) / 10_000);
    const ix = await c.getPlaceAndTakePerpOrderIx(
      {
        marketIndex: m.marketIndex,
        marketType: V().MarketType.PERP,
        orderType: V().OrderType.LIMIT,
        bitFlags: 1,
        baseAssetAmount: new (V().BN)(Math.floor(q.baseUnits * 1e9).toString()),
        direction: input.side === 'long' ? V().PositionDirection.LONG : V().PositionDirection.SHORT,
        price: new (V().BN)(Math.floor(bound * 1e6).toString()),
      },
      undefined,
      undefined,
      undefined,
      subaccount,
    );
    return {
      ...(await prepare(c, owner, [ix])),
      quote: q,
      message: 'Order placement confirms on chain; keeper execution and actual fills are separate.',
    };
  });
}
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner ?? input.authority, 'VELOCITY_AUTHORITY'),
    subaccount = index(input);
  return usingClient(new PublicKey(owner), subaccount, async (c) => {
    const user = await loadUser(c, new PublicKey(owner), subaccount),
      m = marketOf(c, input.market);
    const p = user.perpPositions.find(
      (p) => p.marketIndex === m.marketIndex && !p.baseAssetAmount.isZero(),
    );
    if (!p) throw new Error('no Velocity position');
    const bound =
      Number(c.getMMOracleDataForPerpMarket(m.marketIndex).price.toString()) *
      (1 + ((p.baseAssetAmount.isNeg() ? 1 : -1) * slippage(input.slippageBps)) / 10_000);
    const ix = await c.getPlaceAndTakePerpOrderIx(
      {
        marketIndex: m.marketIndex,
        marketType: V().MarketType.PERP,
        orderType: V().OrderType.LIMIT,
        bitFlags: 1,
        reduceOnly: true,
        baseAssetAmount: p.baseAssetAmount.abs(),
        direction: p.baseAssetAmount.isNeg() ? V().PositionDirection.LONG : V().PositionDirection.SHORT,
        price: new (V().BN)(Math.floor(bound).toString()),
      },
      undefined,
      undefined,
      undefined,
      subaccount,
    );
    return prepare(c, owner, [ix]);
  });
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner ?? input.authority, 'VELOCITY_AUTHORITY'),
    subaccount = index(input);
  return usingClient(new PublicKey(owner), subaccount, async (c) => {
    const user = await loadUser(c, new PublicKey(owner), subaccount),
      m = marketOf(c, input.market);
    const p = user.perpPositions.find(
      (p) => p.marketIndex === m.marketIndex && !p.baseAssetAmount.isZero(),
    );
    if (!p) throw new Error('no Velocity position');
    const side = p.baseAssetAmount.isNeg() ? 'short' : 'long';
    const ts = triggers(
      input,
      side,
      Number(c.getMMOracleDataForPerpMarket(m.marketIndex).price.toString()) / 1e6,
    );
    const instructions = await Promise.all(
      ts.map((t) =>
        c.getPlacePerpOrderIx(
          {
            marketIndex: m.marketIndex,
            marketType: V().MarketType.PERP,
            orderType: V().OrderType.TRIGGER_MARKET,
            reduceOnly: true,
            baseAssetAmount: p.baseAssetAmount.abs(),
            direction: side === 'long' ? V().PositionDirection.SHORT : V().PositionDirection.LONG,
            triggerPrice: new (V().BN)(Math.floor(Number(t.triggerPrice) * 1e6).toString()),
            triggerCondition:
              (t.requestType === 'tp') === (side === 'long')
                ? V().OrderTriggerCondition.ABOVE
                : V().OrderTriggerCondition.BELOW,
          },
          subaccount,
        ),
      ),
    );
    return prepare(c, owner, instructions);
  });
}

/** USDT is Velocity's quote spot market 0 (SDK `MainnetSpotMarkets`). */
export const USDT_MARKET_INDEX = 0;
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
/** Account state for onboarding: user account present and USDT collateral deposited. */
export async function accountState(owner: string, options: AccountInput = {}) {
  const authority = new PublicKey(walletKey(owner, 'VELOCITY_AUTHORITY')),
    subaccount = index(options);
  return usingClient(authority, subaccount, async (c) => {
    const key = V().getUserAccountPublicKeySync(PROGRAM, authority, subaccount);
    if (!(await c.connection.getAccountInfo(key)))
      return { subaccountIndex: subaccount, initialized: false, usdtDeposit: 0, collateralUsd: 0 };
    await loadUser(c, authority, subaccount);
    const user = c.getUser(subaccount);
    return {
      subaccountIndex: subaccount,
      initialized: true,
      // Signed: a negative balance is a USDT borrow against other collateral.
      usdtDeposit: user.getTokenAmount(USDT_MARKET_INDEX).toNumber() / 1e6,
      collateralUsd: user.getTotalCollateral().toNumber() / 1e6,
    };
  });
}
function usdtAmount(usdt: number) {
  if (!Number.isFinite(usdt) || usdt <= 0 || usdt > 1e7) throw new Error('invalid usdt amount');
  return new (V().BN)(Math.round(usdt * 1e6).toString());
}
/**
 * Unsigned onboarding transaction: creates the Velocity user (and its stats account for
 * sub-account 0) and deposits USDT from the wallet's associated token account in one step,
 * through the SDK's own `createInitializeUserAccountAndDepositCollateralIxs`. When the user
 * already exists it is a plain USDT deposit.
 */
export async function buildOnboardDeposit(input: { owner: string; usdt: number } & AccountInput) {
  const owner = walletKey(input.owner, 'VELOCITY_AUTHORITY'),
    authority = new PublicKey(owner),
    subaccount = index(input);
  await velocitySdk();
  const amount = usdtAmount(input.usdt);
  return usingClient(authority, subaccount, async (c) => {
    const spot = c.getSpotMarketAccount(USDT_MARKET_INDEX);
    if (!spot || spot.mint.toBase58() !== USDT_MINT)
      throw new Error('unexpected Velocity USDT spot market');
    const ata = await c.getAssociatedTokenAccount(USDT_MARKET_INDEX, false, undefined, authority);
    const exists = await c.connection.getAccountInfo(
      V().getUserAccountPublicKeySync(PROGRAM, authority, subaccount),
    );
    if (exists) await loadUser(c, authority, subaccount);
    const instructions = exists
      ? await c.getDepositTxnIx(amount, USDT_MARKET_INDEX, ata, subaccount, false, { authority })
      : (
          await c.createInitializeUserAccountAndDepositCollateralIxs(
            amount,
            ata,
            USDT_MARKET_INDEX,
            subaccount,
          )
        ).ixs;
    return {
      venue: id,
      step: exists ? 'deposit' : 'initialize_and_deposit',
      subaccountIndex: subaccount,
      usdt: input.usdt,
      ...(await prepare(c, owner, instructions)),
    };
  });
}
