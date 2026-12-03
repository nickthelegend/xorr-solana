/** Phoenix perpetuals: mainnet data, unsigned orders and read-only simulation. */
import {
  createPhoenixClient,
  TraderStateSnapshotResponseSchema,
  Side,
  OrderFlags,
  calculateLiquidationPriceUsd,
  baseUnitsToBaseLotsWithMarketParams,
  baseLotsToBaseUnits,
  symbol,
  Direction,
  StopLossOrderKind,
  priceUsdToTicksWithMarketParams,
  getPhoenixConditionalOrdersAddress,
  getPhoenixTraderSubaccountAddress,
  type Authority,
  type PhoenixProgramAddress,
  type TriggerOrderParamsInput,
} from '@ellipsis-labs/rise';
import {
  Connection,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  ComputeBudgetProgram,
} from '@solana/web3.js';
import {
  mainnetConnection,
  prepareUnsigned,
  walletKey,
  type OpenInput,
  type AccountInput,
  type CloseInput,
  type TriggerInput,
  triggers,
} from './shared.js';
import { publicJson } from './public-api.js';
export const id = 'phoenix';
export const label = 'Phoenix Perps';
export const PROGRAM = new PublicKey('EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih');
export const API = 'https://perp-api.phoenix.trade';
const TTL = 15000,
  cache = new Map<string, { at: number; promise: Promise<unknown> }>();
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.promise as Promise<T>;
  if (cache.size > 512) for (const [k, v] of cache) if (Date.now() - v.at >= TTL) cache.delete(k);
  const entry = { at: Date.now(), promise: Promise.resolve(undefined) as Promise<T> };
  entry.promise = fn()
    .then((value) => {
      entry.at = Date.now();
      return value;
    })
    .catch((e) => {
      if (cache.get(key) === entry) cache.delete(key);
      throw e;
    });
  cache.set(key, entry);
  return entry.promise;
}
const FLIGHT_PROGRAM = new PublicKey('F1ightu9cujFYo34k9CabifLrJT8qzfDVM2Q7BqhJn2W');
function builderConfig() {
  const value = process.env.XORR_PHOENIX_BUILDER;
  if (!value) return undefined;
  const builder = new PublicKey(value);
  if (!PublicKey.isOnCurve(builder.toBytes())) throw new Error('Invalid XORR_PHOENIX_BUILDER public address');
  return { builderAuthority: builder.toBase58() as Authority, feeBpsOverride: 0n };
}
async function usingClient<T>(
  fn: (client: ReturnType<typeof createPhoenixClient>) => Promise<T>,
  flight?: ReturnType<typeof builderConfig>,
): Promise<T> {
  const client = createPhoenixClient({
    apiUrl: API,
    ...(flight ? { flight } : {}),
    phoenixEnv: 'prod',
    programAddress: PROGRAM.toBase58() as PhoenixProgramAddress,
    auth: false,
    ws: false,
    exchangeMetadata: { stream: false, rpc: { enabled: false } },
    timeout: 15000,
    rateLimitRetry: false,
    rateLimitCooldown: false,
  });
  try {
    return await fn(client);
  } finally {
    client.dispose();
  }
}
export const authorityKey = (value?: string) => walletKey(value, 'PHOENIX_AUTHORITY');
function index(value: number | undefined, _variable: string, fallback = 0) {
  const n = value ?? fallback;
  if (!Number.isSafeInteger(n) || n < 0 || n > 255)
    throw new Error('account index must be an integer from 0 to 255');
  return n;
}
export const simulationConnection = () => mainnetConnection('PHOENIX_RPC');
export const available = () => true;
export async function info() {
  const rows = await perpMarkets();
  return {
    chain: 'solana',
    cluster: 'mainnet-beta',
    mode: 'unsigned-mainnet',
    signing: 'external',
    program: PROGRAM.toBase58(),
    marketCount: rows.length,
  };
}
export async function swap() {
  throw new Error(
    'phoenix: the desk never signs or submits — approve and sign with your own wallet',
  );
}
export async function perpMarkets() {
  return cached('markets', () =>
    usingClient(async (client) => {
      const [markets, stats] = await Promise.all([
        client.api.markets().getMarkets(),
        client.api.markets().getLatestMarketsStats(),
      ]);
      const prices = new Map(stats.markets.map((s) => [s.symbol, s]));
      return markets.map((m) => {
        const s = prices.get(m.symbol);
        return {
          market: m.symbol,
          name: m.metadata?.name || m.symbol,
          marketAddress: m.marketPubkey,
          assetClass: m.metadata?.assetClass || null,
          status: m.marketStatus,
          isolatedOnly: m.isolatedOnly,
          markPrice: s?.mark_price ?? null,
          maxLeverage: Math.max(...m.leverageTiers.map((t) => t.maxLeverage)),
          funding: s
            ? {
                ratePercent: s.current_funding_rate,
                eightHourRatePercent: s.eight_hour_funding_rate,
                annualizedRatePercent: s.annualized_funding_rate,
                intervalSeconds: m.fundingIntervalSeconds,
              }
            : null,
          takerFeeRate: m.takerFee,
          makerFeeRate: m.makerFee,
          tickSize: m.tickSize,
          baseLotsDecimals: m.baseLotsDecimals,
          leverageTiers: m.leverageTiers,
          riskFactors: m.riskFactors,
          observedAt: s ? new Date(Number(s.timestamp_ms)).toISOString() : null,
        };
      });
    }),
  );
}
export const markets = perpMarkets;
async function marketOf(value: string) {
  const symbol = String(value || '')
    .toUpperCase()
    .replace(/-PERP$/, '');
  const market = (await perpMarkets()).find(
    (m) => m.market === symbol || m.marketAddress === value,
  );
  if (!market) throw new Error(`unknown Phoenix market: ${value}`);
  return market;
}
async function bookOf(market: string) {
  return cached(`book:${market}`, () =>
    usingClient((c) => c.api.orderbook().getOrderbook(market, { includeSplines: true })),
  );
}
type BookSide = readonly (readonly [number, number])[];
/**
 * The live book trimmed for a screen (2026-11-19, the web terminal's order book): the best `depth` levels a side, asks
 * from the lowest and bids from the highest, each with the running dollar total from the touch, and the mid and spread.
 * Sizes are in the market's base units, as Phoenix reports them. Pure.
 */
export function bookLevels(book: { asks: BookSide; bids: BookSide }, depth = 12) {
  const clean = (side: BookSide) => side.filter(([p, q]) => p > 0 && q > 0);
  const totals = (rows: (readonly [number, number])[]) => {
    let total = 0;
    return rows.map(([price, size]) => ({ price, size, totalUsd: (total += price * size) }));
  };
  const asks = clean(book.asks).slice().sort((a, b) => a[0] - b[0]).slice(0, depth);
  const bids = clean(book.bids).slice().sort((a, b) => b[0] - a[0]).slice(0, depth);
  const bestAsk = asks[0]?.[0] ?? null,
    bestBid = bids[0]?.[0] ?? null;
  const mid = bestAsk != null && bestBid != null ? (bestAsk + bestBid) / 2 : null;
  return {
    asks: totals(asks),
    bids: totals(bids),
    mid,
    spreadBps: mid != null && bestAsk != null && bestBid != null ? ((bestAsk - bestBid) / mid) * 10_000 : null,
  };
}
const bookReads = new Map<string, { at: number; promise: Promise<Awaited<ReturnType<typeof bookOf>>> }>();
/** The book for a screen, read at most every 3 seconds per market (the quote path keeps its own 15-second cache). */
export async function orderBook(value: string, depth = 12) {
  const m = await marketOf(value);
  let hit = bookReads.get(m.market);
  if (!hit || Date.now() - hit.at > 3_000) {
    const entry = {
      at: Date.now(),
      promise: usingClient((c) => c.api.orderbook().getOrderbook(m.market, { includeSplines: true })),
    };
    entry.promise.catch(() => {
      if (bookReads.get(m.market) === entry) bookReads.delete(m.market);
    });
    bookReads.set(m.market, entry);
    hit = entry;
  }
  const book = await hit.promise;
  return {
    venue: 'phoenix' as const,
    market: m.market,
    ...bookLevels(book, depth),
    slot: book.slot,
    observedAt: new Date().toISOString(),
    cluster: 'mainnet-beta' as const,
  };
}
function lotsDecimal(lots: bigint, decimals: number) {
  const digits = (lots < 0n ? -lots : lots).toString().padStart(decimals + 1, '0');
  return decimals ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits;
}
function walk(book: Awaited<ReturnType<typeof bookOf>>, side: 'long' | 'short', units: number) {
  const levels = (side === 'long' ? book.asks : book.bids)
    .slice()
    .sort((a, b) => (side === 'long' ? a[0] - b[0] : b[0] - a[0]));
  let left = units,
    cost = 0,
    worst = null;
  for (const [price, size] of levels) {
    if (!(price > 0) || !(size > 0)) continue;
    const take = Math.min(left, size);
    cost += take * price;
    left -= take;
    worst = price;
    if (left <= Math.max(1e-12, units * 1e-12)) break;
  }
  if (left > Math.max(1e-12, units * 1e-12) || !worst)
    throw new Error('insufficient live Phoenix orderbook depth for this size');
  return { entryPrice: cost / units, notionalUsd: cost, worstPrice: worst, slot: book.slot };
}
export async function perpQuote({ market, side, usd, leverage }: OpenInput) {
  if (side !== 'long' && side !== 'short') throw new Error('side must be "long" or "short"');
  usd = Number(usd);
  leverage = Number(leverage);
  if (!Number.isFinite(usd) || usd <= 0 || !Number.isFinite(leverage) || leverage < 1)
    throw new Error('usd must be positive and leverage must be at least 1');
  const m = await marketOf(market);
  if (m.status !== 'active') throw new Error(`Phoenix market is ${m.status}`);
  if (m.markPrice == null || !(m.markPrice > 0))
    throw new Error('Phoenix mark price is unavailable');
  if (!Number.isFinite(usd * leverage) || usd * leverage > 1e12)
    throw new Error('order size is out of range');
  const lots = baseUnitsToBaseLotsWithMarketParams((usd * leverage) / m.markPrice, m);
  if (lots <= 0n || lots > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('order size rounds below one base lot or exceeds safe precision');
  const tier = m.leverageTiers.find((t) => lots <= BigInt(t.maxSizeBaseLots));
  if (!tier || leverage > tier.maxLeverage)
    throw new Error(
      `leverage exceeds size tier maximum (${tier?.maxLeverage ?? 'no available tier'})`,
    );
  const baseUnits = baseLotsToBaseUnits(lots, m.baseLotsDecimals);
  const book = await bookOf(m.market);
  const execution = walk(book, side, baseUnits);
  const liquidity = (side === 'long' ? book.asks : book.bids).reduce(
    (sum, [price, size]) => sum + price * size,
    0,
  );
  const fee = execution.notionalUsd * m.takerFeeRate;
  if (fee >= usd) throw new Error('fees consume collateral');
  if (m.riskFactors.maintenanceBps == null)
    throw new Error('Phoenix maintenance factor unavailable');
  const liquidationPrice = calculateLiquidationPriceUsd({
    positionSize: side === 'long' ? baseUnits : -baseUnits,
    entryPriceUsd: execution.entryPrice,
    leverage: tier.maxLeverage,
    maintenanceMarginBps: m.riskFactors.maintenanceBps,
    upnlRiskFactorBps: m.riskFactors.upnlBps,
    collateralUsd: usd - fee,
  });
  return {
    venue: id,
    cluster: 'mainnet-beta',
    mode: 'unsigned-mainnet',
    market: m.market,
    side,
    collateralUsd: usd,
    leverage,
    baseLots: lots.toString(),
    baseUnits,
    baseUnitsDecimal: lotsDecimal(lots, m.baseLotsDecimals),
    ...execution,
    markPrice: m.markPrice,
    priceImpactPct: (execution.entryPrice / m.markPrice - 1) * 100,
    fee,
    feeRate: m.takerFeeRate,
    liquidity,
    liquidityUnit: 'USD visible orderbook depth on execution side',
    platformFee: { bps: 0, display: '0% fee' },
    feeBasis: 'standard taker fee; account discounts are not assumed',
    funding: m.funding,
    liquidationPrice,
    liquidationBasis:
      'SDK estimate for this position alone with the requested USD collateral, after entry fee; excludes other account positions, orders, SOL collateral and future funding',
    maxLeverage: tier.maxLeverage,
    observedAt: m.observedAt,
  };
}
export const quote = perpQuote;
export async function price(market: string) {
  return (await marketOf(market)).markPrice;
}
async function traderState(authority: string, traderPdaIndex: number) {
  return cached(`trader:${authority}:${traderPdaIndex}`, async () => {
    // The SDK drops margin from its parsed snapshot. Read the venue's liquidation
    // figure from the very same response so marks and margin share a slot.
    type MarginRow = { subaccountIndex: number; margin?: { positions?: Record<string, { liquidationPrice?: { ui?: string } }> } };
    const raw = await publicJson<{ snapshot: { subaccounts: MarginRow[] } }>(
      `${API}/v1/trader/state/${encodeURIComponent(authority)}?traderPdaIndex=${traderPdaIndex}`,
    );
    const state = TraderStateSnapshotResponseSchema.parse(raw);
    const margins = new Map(raw.snapshot.subaccounts.map(sub => [sub.subaccountIndex, sub.margin]));
    return { ...state, margins };
  });
}
export async function positions(authority: string, options: AccountInput = {}) {
  authority = authorityKey(authority);
  const traderPdaIndex = index(options.traderPdaIndex, 'PHOENIX_TRADER_PDA_INDEX');
  const [state, markets] = await Promise.all([
    traderState(authority, traderPdaIndex),
    perpMarkets(),
  ]);

  const bySymbol = new Map(markets.map((m) => [m.market, m]));
  return state.snapshot.subaccounts.flatMap((sub) =>
    sub.positions.flatMap((p) => {
      const lots = BigInt(p.basePositionLots);
      if (!lots) return [];
      const m = bySymbol.get(p.symbol);
      if (!m) throw new Error(`position market metadata unavailable: ${p.symbol}`);
      const units = baseLotsToBaseUnits(lots, m.baseLotsDecimals);
      const entry =
        p.entryPriceUsd == null
          ? (Number(p.entryPriceTicks) * m.tickSize * 10 ** m.baseLotsDecimals) / 1e6
          : Number(p.entryPriceUsd);
      const liquidation = Number(state.margins.get(sub.subaccountIndex)?.positions?.[p.symbol]?.liquidationPrice?.ui);
      return [
        {
          authority,
          traderPdaIndex,
          subaccountIndex: sub.subaccountIndex,
          market: p.symbol,
          side: lots > 0n ? ('long' as const) : ('short' as const),
          baseLots: lots.toString(),
          baseUnits: Math.abs(units),
          baseUnitsDecimal: lotsDecimal(lots, m.baseLotsDecimals),
          entryPrice: entry,
          liquidationPrice: Number.isFinite(liquidation) && liquidation > 0 ? liquidation : null,
          markPrice: m.markPrice,
          notionalUsd: m.markPrice == null ? null : Math.abs(units) * m.markPrice,
          unrealizedPnlUsd: m.markPrice == null ? null : units * (m.markPrice - entry),
          unsettledFundingQuoteLots: p.unsettledFundingQuoteLots,
          accountCollateralQuoteLots: sub.collateral,
          cluster: 'mainnet-beta',
          slot: state.slot,
        },
      ];
    }),
  );
}
export const balances = positions;
function web3Instruction(
  ix: Awaited<ReturnType<ReturnType<typeof createPhoenixClient>['ixs']['buildPlaceMarketOrder']>>,
  expected = PROGRAM,
) {
  if (ix.programAddress !== expected.toBase58())
    throw new Error('unexpected program in Phoenix order instruction');
  return new TransactionInstruction({
    programId: expected,
    data: Buffer.from(ix.data),
    keys: ix.accounts.map((a) => ({
      pubkey: new PublicKey(a.address),
      isSigner: !!(a.role & 2),
      isWritable: !!(a.role & 1),
    })),
  });
}
async function orderInstruction({
  authority,
  market,
  side,
  baseUnits,
  priceLimit,
  reduceOnly,
  traderPdaIndex,
  subaccountIndex,
}: {
  authority: string;
  market: string;
  side: 'long' | 'short';
  baseUnits: string;
  priceLimit: number;
  reduceOnly: boolean;
  traderPdaIndex: number;
  subaccountIndex: number;
}) {
  const flight = builderConfig();
  return usingClient(async (c) => {
    const snapshot = await c.exchange.ready();
    if (snapshot.exchange.programId !== PROGRAM.toBase58())
      throw new Error('unexpected Phoenix exchange deployment');
    const orderPacket = await c.orderPackets.buildMarketOrderPacket({
      symbol: market,
      side: side === 'long' ? Side.Bid : Side.Ask,
      baseUnits: String(baseUnits),
      priceLimitUsd: String(priceLimit),
      orderFlags: reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None,
    });
    const ix = await c.ixs.buildPlaceMarketOrder({
      authority: authority as Authority,
      symbol: symbol(market),
      orderPacket,
      traderPdaIndex,
      traderSubaccountIndex: subaccountIndex,
    });
    return { instruction: web3Instruction(ix, flight ? FLIGHT_PROGRAM : PROGRAM), orderPacket, builder: flight?.builderAuthority ?? null };
  }, flight);
}
async function compileOrder(authority: string, instructions: TransactionInstruction[]) {
  const connection = await simulationConnection(),
    latest = await connection.getLatestBlockhash();
  const message = new TransactionMessage({
    payerKey: new PublicKey(authority),
    recentBlockhash: latest.blockhash,
    instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 1400000 }), ...instructions],
  }).compileToV0Message();
  return new VersionedTransaction(message);
}
async function serialize<T extends Record<string, unknown>>(
  authority: string,
  instructions: TransactionInstruction[],
  metadata: T,
) {
  return {
    ...metadata,
    ...(await prepareUnsigned(
      await compileOrder(authority, instructions),
      authority,
      'PHOENIX_RPC',
    )),
  };
}
function tolerance(value = 100) {
  if (!Number.isInteger(value) || value < 0 || value > 1000)
    throw new Error('slippageBps must be an integer from 0 to 1000');
  return value;
}
/** Raw instruction build for read-only diagnostics. HTTP only exposes the fully simulated buildOpen. */
export async function buildOpenCandidate(input: OpenInput) {
  const authority = authorityKey(input.authority || input.owner),
    slippageBps = tolerance(input.slippageBps);
  const traderPdaIndex = index(input.traderPdaIndex, 'PHOENIX_TRADER_PDA_INDEX'),
    subaccountIndex = index(input.subaccountIndex, 'PHOENIX_SUBACCOUNT_INDEX');
  const q = await perpQuote(input),
    m = await marketOf(q.market);
  if (m.isolatedOnly && subaccountIndex === 0)
    throw new Error(
      'Setup required: PHOENIX_SUBACCOUNT_INDEX (an isolated subaccount is required for this market)',
    );
  const onboardingState = await onboarding(authority, { traderPdaIndex, subaccountIndex });
  const built = await orderInstruction({
    authority,
    market: q.market,
    side: q.side,
    baseUnits: q.baseUnitsDecimal,
    priceLimit: q.worstPrice * (1 + ((q.side === 'long' ? 1 : -1) * slippageBps) / 10000),
    reduceOnly: false,
    traderPdaIndex,
    subaccountIndex,
  });
  return {
    transaction: await compileOrder(authority, [built.instruction]),
    builder: built.builder,
    quote: q,
    slippageBps,
    traderPdaIndex,
    subaccountIndex,
    reduceOnly: false,
    onboardingState,
    signWith: authority,
    collateralNote:
      'USD is the sizing budget; this order does not deposit or transfer collateral. Actual leverage is account-wide.',
  };
}
export async function buildOpen(input: OpenInput) {
  const { transaction, ...metadata } = await buildOpenCandidate(input);
  if (!metadata.onboardingState.canOpen)
    throw new Error(`Setup required: PHOENIX_AUTHORITY (${metadata.onboardingState.state})`);
  return { ...metadata, ...(await prepareUnsigned(transaction, metadata.signWith, 'PHOENIX_RPC')) };
}
export async function buildClose(input: CloseInput) {
  const authority = authorityKey(input.authority || input.owner),
    m = await marketOf(input.market),
    slippageBps = tolerance(input.slippageBps);
  const rows = (await positions(authority, input)).filter(
    (p) =>
      p.market === m.market &&
      (input.subaccountIndex == null || p.subaccountIndex === Number(input.subaccountIndex)),
  );
  if (!rows.length) throw new Error('no open Phoenix position in the requested market/subaccount');
  if (rows.length > 1)
    throw new Error('specify subaccountIndex to close one of multiple positions in this market');
  const p = rows[0]!,
    side = p.side === 'long' ? 'short' : 'long',
    execution = walk(await bookOf(m.market), side, p.baseUnits);
  const built = await orderInstruction({
    authority,
    market: m.market,
    side,
    baseUnits: p.baseUnitsDecimal,
    priceLimit: execution.worstPrice * (1 + ((side === 'long' ? 1 : -1) * slippageBps) / 10000),
    reduceOnly: true,
    traderPdaIndex: p.traderPdaIndex,
    subaccountIndex: p.subaccountIndex,
  });
  return serialize(authority, [built.instruction], {
    builder: built.builder,
    market: m.market,
    side,
    baseUnits: p.baseUnits,
    reduceOnly: true,
    slippageBps,
    traderPdaIndex: p.traderPdaIndex,
    subaccountIndex: p.subaccountIndex,
  });
}

export async function funding(market: string) {
  const m = await marketOf(market);
  if (!m.funding) throw new Error('Phoenix funding unavailable');
  return { market: m.market, kind: 'funding' as const, ...m.funding, observedAt: m.observedAt };
}

/** Activation can require a Phoenix co-signature. This endpoint only reads states. */
export async function onboarding(authority: string, options: AccountInput = {}) {
  authority = authorityKey(authority);
  const traderPdaIndex = index(options.traderPdaIndex, 'PHOENIX_TRADER_PDA_INDEX');
  const subaccountIndex = index(options.subaccountIndex, 'PHOENIX_SUBACCOUNT_INDEX');
  const [trader, exchange] = await Promise.all([
    traderState(authority, traderPdaIndex),
    cached('exchange', () => usingClient((c) => c.exchange.ready())),
  ]);
  const sub = trader.snapshot.subaccounts.find((s) => s.subaccountIndex === subaccountIndex);
  const capabilities = sub?.capabilities ?? trader.snapshot.capabilities;
  const access = capabilities.capabilities.riskIncreasingTrade;
  const funded =
    !!sub &&
    (BigInt(sub.collateral) > 0n ||
      sub.spotCollaterals?.some((c) => BigInt(c.balance) > 0n) === true);
  let state: string;
  if (exchange.exchange.gated && traderPdaIndex !== 0) state = 'unsupported_pda_index';
  else if (trader.snapshot.capabilities.state === 'uninitialized') state = 'needs_registration';
  else if (!sub) state = 'needs_subaccount';
  else if (capabilities.state === 'frozen') state = 'frozen';
  else if (capabilities.state === 'reduceOnly') state = 'reduce_only';
  else if (!access.immediate && !access.viaColdActivation) state = 'needs_activation';
  else if (!funded) state = 'needs_funding';
  else state = access.immediate ? 'ready' : 'ready_via_cold_activation';
  return {
    authority,
    traderPdaIndex,
    subaccountIndex,
    state,
    activityState: capabilities.state,
    canOpen: state === 'ready' || state === 'ready_via_cold_activation',
    canReduce: capabilities.capabilities.riskReducingTrade,
    funded,
    gated: exchange.exchange.gated,
    capabilities: capabilities.capabilities,
    collateralQuoteLots: sub?.collateral ?? null,
    slot: trader.slot,
    onboardingUrl: 'https://phoenix.trade',
    nextStep: state.startsWith('ready')
      ? null
      : 'Complete registration, activation and collateral deposit with your wallet in Phoenix.',
    signing: 'external',
    cluster: 'mainnet-beta',
  };
}

export async function buildTpsl(input: TriggerInput) {
  const authority = authorityKey(input.authority || input.owner),
    m = await marketOf(input.market);
  const traderPdaIndex = index(input.traderPdaIndex, 'PHOENIX_TRADER_PDA_INDEX');
  const rows = (await positions(authority, { traderPdaIndex })).filter(
    (p) =>
      p.market === m.market &&
      (input.subaccountIndex == null || p.subaccountIndex === input.subaccountIndex),
  );
  if (rows.length !== 1)
    throw new Error('specify one open Phoenix position and subaccountIndex for TP/SL');
  const p = rows[0]!,
    subaccountIndex = p.subaccountIndex,
    bps = tolerance(input.slippageBps);
  if (m.markPrice == null) throw new Error('Phoenix mark price unavailable');
  const legs = triggers(input, p.side, m.markPrice);
  const conn = await simulationConnection();
  const traderAccount = await getPhoenixTraderSubaccountAddress({
    authority: authority as Authority,
    traderPdaIndex,
    subaccountIndex,
    phoenixProgramAddress: PROGRAM.toBase58() as PhoenixProgramAddress,
  });
  const conditionalAddress = await getPhoenixConditionalOrdersAddress({
    traderAccount,
    phoenixProgramAddress: PROGRAM.toBase58() as PhoenixProgramAddress,
  });
  const exists = await conn.getAccountInfo(new PublicKey(conditionalAddress));
  if (exists && !exists.owner.equals(PROGRAM))
    throw new Error('invalid Phoenix conditional account owner');
  const flight = builderConfig();
  const instructions = await usingClient(async (c) => {
    const ixs: TransactionInstruction[] = [];
    if (!exists)
      ixs.push(
        web3Instruction(
          await c.ixs.buildCreateConditionalOrdersAccount({
            authority: authority as Authority,
            traderPdaIndex,
            traderSubaccountIndex: subaccountIndex,
          }),
        ),
      );
    let greaterTriggerOrder: TriggerOrderParamsInput | undefined,
      lessTriggerOrder: TriggerOrderParamsInput | undefined;
    for (const leg of legs) {
      const greater = Number(leg.triggerPrice) > m.markPrice!;
      const order: TriggerOrderParamsInput = {
        triggerDirection: greater ? Direction.GreaterThan : Direction.LessThan,
        tradeSide: p.side === 'long' ? Side.Ask : Side.Bid,
        orderKind: StopLossOrderKind.IOC,
        triggerPrice: priceUsdToTicksWithMarketParams(leg.triggerPrice, m),
        slippageBps: bps,
      };
      if (greater) greaterTriggerOrder = order;
      else lessTriggerOrder = order;
    }
    ixs.push(
      web3Instruction(
        await c.ixs.buildPlacePositionConditionalOrder({
          authority: authority as Authority,
          symbol: symbol(m.market),
          greaterTriggerOrder,
          lessTriggerOrder,
          sizePercent: 100,
          traderPdaIndex,
          traderSubaccountIndex: subaccountIndex,
        }),
        flight ? FLIGHT_PROGRAM : PROGRAM,
      ),
    );
    return ixs;
  }, flight);
  return serialize(authority, instructions, {
    venue: id,
    market: m.market,
    traderPdaIndex,
    subaccountIndex,
    triggers: legs,
    reduceOnly: true,
    sizePercent: 100,
  });
}

const ONBOARD_PROGRAMS = new Set([
  PROGRAM.toBase58(),
  'ComputeBudget111111111111111111111111111111',
  '11111111111111111111111111111111',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
]);
/**
 * Trader registration as documented (docs.phoenix.trade/sdk/register): Phoenix's
 * `build-register-ixs` returns the instructions with the wallet as fee payer and trader
 * authority (PDA and subaccount index 0); the Phoenix onboarder co-signs and broadcasts
 * through `send-register-ixs` after the wallet signs. Returned as a co-signed candidate,
 * simulated on mainnet with sigVerify:false before any signature is requested.
 */
export async function buildRegister(owner: string) {
  const authority = authorityKey(owner);
  const state = await onboarding(authority);
  if (state.state !== 'needs_registration')
    throw new Error(`Phoenix trader already registered (${state.state})`);
  const built = await usingClient((c) =>
    c.api.exchange().buildRegisterIxs({ traderAuthority: authority, txFeePayer: authority }),
  );
  if (built.txFeePayer !== authority) throw new Error('unexpected Phoenix register fee payer');
  const instructions = built.instructions.map(
    (ix) =>
      new TransactionInstruction({
        programId: new PublicKey(ix.programId),
        data: Buffer.from(ix.data),
        keys: ix.keys.map((k) => ({
          pubkey: new PublicKey(k.pubkey),
          isSigner: k.isSigner,
          isWritable: k.isWritable,
        })),
      }),
  );
  for (const ix of instructions)
    for (const k of ix.keys)
      if (
        k.isSigner &&
        !k.pubkey.equals(new PublicKey(authority)) &&
        k.pubkey.toBase58() !== built.traderOnboarder
      )
        throw new Error('unexpected signer in Phoenix registration');
  const tx = await compileOrder(authority, instructions);
  const base64 = Buffer.from(tx.serialize()).toString('base64');
  const { simulateCosigned } = await import('./cosigned-orders.js');
  const sim = await simulateCosigned(
    base64,
    authority,
    await simulationConnection(),
    ONBOARD_PROGRAMS,
  );
  return {
    signing: 'cosigned' as const,
    venue: 'phoenix' as const,
    action: 'register',
    signWith: authority,
    transaction: base64,
    coSigners: sim.coSigners,
    submit: {
      traderAuthority: authority,
      txFeePayer: authority,
      maxPositions: built.maxPositions,
    },
    computeUnits: sim.unitsConsumed,
    simulation: { sigVerify: false as const, ok: true as const, unitsConsumed: sim.unitsConsumed },
    traderPda: built.traderPda,
  };
}

/**
 * Collateral deposit (docs.phoenix.trade/sdk/collateral): wallet USDC is converted to
 * Phoenix canonical tokens through Ember and deposited into the trader account, as the SDK's
 * `buildDepositIxs` returns them. Wallet-only signer; shared simulation path.
 */
export async function buildDeposit(input: { owner: string; usdc: number } & AccountInput) {
  return buildCollateral(input, 'deposit');
}

export async function buildCollateral(input: { owner: string; usdc: number } & AccountInput, direction: 'deposit' | 'withdraw') {
  const authority = authorityKey(input.owner);
  if (!Number.isFinite(input.usdc) || input.usdc <= 0 || input.usdc > 1e7)
    throw new Error('invalid usdc amount');
  const traderPdaIndex = index(input.traderPdaIndex, 'PHOENIX_TRADER_PDA_INDEX'),
    subaccountIndex = index(input.subaccountIndex, 'PHOENIX_SUBACCOUNT_INDEX');
  const state = await onboarding(authority, { traderPdaIndex, subaccountIndex });
  if (state.state === 'needs_registration')
    throw new Error('Setup required: PHOENIX_REGISTRATION (register the trader first)');
  const params = {
    authority: authority as Authority,
    amount: BigInt(Math.round(input.usdc * 1e6)),
    traderPdaIndex,
    traderSubaccountIndex: subaccountIndex,
  };
  const result = await usingClient(async c => direction === 'deposit'
    ? c.ixs.buildDepositIxs(params)
    : c.ixs.buildWithdrawIxs(params));
  const ember = 'emberDeposit' in result.named ? result.named.emberDeposit.programAddress : result.named.emberWithdraw.programAddress;
  const instructions = result.instructions.map((ix) => {
    if (!ONBOARD_PROGRAMS.has(ix.programAddress) && ix.programAddress !== ember)
      throw new Error('unexpected program in Phoenix deposit');
    return new TransactionInstruction({
      programId: new PublicKey(ix.programAddress),
      data: Buffer.from(ix.data),
      keys: ix.accounts.map((a) => ({
        pubkey: new PublicKey(a.address),
        isSigner: !!(a.role & 2),
        isWritable: !!(a.role & 1),
      })),
    });
  });
  return serialize(authority, instructions, {
    venue: id,
    step: direction,
    usdc: input.usdc,
    traderPdaIndex,
    subaccountIndex,
  });
}
