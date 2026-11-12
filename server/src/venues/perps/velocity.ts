/** Fresh Velocity deployment and USDT collateral. Never uses a Drift program/account. */
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import {
  VelocityClient,
  BulkAccountLoader,
  BN,
  PositionDirection,
  OrderType,
  OrderTriggerCondition,
  MarketType,
  isVariant,
  decodeName,
  getUserAccountPublicKeySync,
} from '@velocity-exchange/sdk';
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
async function usingClient<T>(
  owner: PublicKey,
  subaccountIndex: number,
  fn: (c: VelocityClient) => Promise<T>,
): Promise<T> {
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
  decodeName(m.name).replace(/-PERP$/, '');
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
    c
      .getPerpMarketAccounts()
      .map((m) => ({
        market: symbolOf(m),
        name: decodeName(m.name),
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
  if (!isVariant(m.status, 'active')) throw new Error('Velocity market is not active');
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
  const key = getUserAccountPublicKeySync(PROGRAM, owner, subaccount);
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
    const key = getUserAccountPublicKeySync(PROGRAM, authority, subaccount);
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
async function prepare(c: VelocityClient, owner: string, instructions: TransactionInstruction[]) {
  const luts = await c.fetchAllLookupTableAccounts();
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: new PublicKey(owner),
      instructions,
      recentBlockhash: (await c.connection.getLatestBlockhash()).blockhash,
    }).compileToV0Message(luts),
  );
  return prepareUnsigned(tx, owner, 'VELOCITY_RPC');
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
        marketType: MarketType.PERP,
        orderType: OrderType.LIMIT,
        bitFlags: 1,
        baseAssetAmount: new BN(Math.floor(q.baseUnits * 1e9).toString()),
        direction: input.side === 'long' ? PositionDirection.LONG : PositionDirection.SHORT,
        price: new BN(Math.floor(bound * 1e6).toString()),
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
        marketType: MarketType.PERP,
        orderType: OrderType.LIMIT,
        bitFlags: 1,
        reduceOnly: true,
        baseAssetAmount: p.baseAssetAmount.abs(),
        direction: p.baseAssetAmount.isNeg() ? PositionDirection.LONG : PositionDirection.SHORT,
        price: new BN(Math.floor(bound).toString()),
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
            marketType: MarketType.PERP,
            orderType: OrderType.TRIGGER_MARKET,
            reduceOnly: true,
            baseAssetAmount: p.baseAssetAmount.abs(),
            direction: side === 'long' ? PositionDirection.SHORT : PositionDirection.LONG,
            triggerPrice: new BN(Math.floor(Number(t.triggerPrice) * 1e6).toString()),
            triggerCondition:
              (t.requestType === 'tp') === (side === 'long')
                ? OrderTriggerCondition.ABOVE
                : OrderTriggerCondition.BELOW,
          },
          subaccount,
        ),
      ),
    );
    return prepare(c, owner, instructions);
  });
}
