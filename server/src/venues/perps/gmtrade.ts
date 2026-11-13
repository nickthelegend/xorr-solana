/**
 * GMTrade (GMX-Solana, `gmsol-store`) on Solana mainnet through the pinned official SDK,
 * `@gmsol-labs/gmsol-sdk` 0.11.0 (its wasm build matches the on-chain IDL 0.11.0).
 *
 * GMTrade is a GMX V2 pool venue: an order transaction creates the order and escrows the
 * collateral; a GMTrade keeper then executes it at its Chainlink Data Streams price, or
 * cancels and refunds it. This adapter only builds the user's own create-order
 * transaction; it never signs, sends, or acts as a keeper.
 *
 * Reference prices come from fully verified Pyth push-oracle accounts no older than 60
 * seconds. They drive the SDK's own execution simulation (fees, price impact, liquidity,
 * liquidation) and the acceptable-price bound on every order. Markets without a fresh
 * public reference (some commodities, USD/xxx pairs, US equities outside their Pyth
 * schedule) are listed but cannot quote or build.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import bs58 from 'bs58';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import type * as Sdk from '@gmsol-labs/gmsol-sdk';
import {
  mainnetConnection,
  withScanConnection,
  prepareUnsigned,
  walletKey,
  slippage,
  triggers,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
  type AccountInput,
} from './shared.js';
import { feedIds, pushPrices, type PushPrice } from './pyth-push.js';
import { feeLine } from '../../trade/fees.js';

export const id = 'gmtrade',
  label = 'GMTrade';
export const PROGRAM = new PublicKey('Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo');
export const STORE = new PublicKey('CTDLvGGXnoxvqLyTpGzdGLg9pD6JexKxKXSV8tqqo8bN');
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const WSOL = 'So11111111111111111111111111111111111111112';
const RPC = 'GMTRADE_RPC';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
/** Programs a GMTrade create-order transaction may invoke. Anything else fails closed. */
const ALLOWED_PROGRAMS = new Set([
  PROGRAM.toBase58(),
  'ComputeBudget111111111111111111111111111111',
  '11111111111111111111111111111111',
  TOKEN_PROGRAM,
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
]);
export const UNIT = 10n ** 20n; // GMX-Solana USD values and unit prices use 20 decimals.

type WasmRuntime = {
  instantiate(
    bytes: Uint8Array,
    imports: Record<string, Record<string, unknown>>,
  ): Promise<{ instance: { exports: Record<string, unknown> } }>;
};
// The server's lib config has no DOM/wasm globals typed; Node provides WebAssembly at runtime.
const wasmRuntime = () => (globalThis as unknown as { WebAssembly: WasmRuntime }).WebAssembly;
type Bg = typeof Sdk & { __wbg_set_wasm(exports: unknown): void };
const SDK_BG: string = '@gmsol-labs/gmsol-sdk/index_bg.js';
let sdkPromise: Promise<Bg> | undefined;
/**
 * The package is a bundler-target wasm build. It is instantiated here from its own file so
 * it runs under plain Node ESM; its random-number glue asks for a CommonJS `module`, so the
 * module accessor is answered with this file's `require` (used only for `crypto`).
 */
export function loadSdk(): Promise<Bg> {
  sdkPromise ??= (async () => {
    const require = createRequire(import.meta.url);
    const bg = (await import(SDK_BG)) as Bg;
    const imports = Object.fromEntries(
      Object.entries(bg).map(([k, v]) => [
        k,
        k.startsWith('__wbg_static_accessor_MODULE_') ? () => ({ require }) : v,
      ]),
    );
    const { instance } = await wasmRuntime().instantiate(
      readFileSync(require.resolve('@gmsol-labs/gmsol-sdk/index_bg.wasm')),
      { './index_bg.js': imports },
    );
    bg.__wbg_set_wasm(instance.exports);
    (instance.exports.__wbindgen_start as () => void)();
    const program = bg.default_store_program();
    if (program.id !== PROGRAM.toBase58() || program.store !== STORE.toBase58())
      throw new Error('unexpected GMTrade store deployment');
    return bg;
  })();
  sdkPromise.catch(() => {
    sdkPromise = undefined;
  });
  return sdkPromise;
}

const discriminator = (name: string) =>
  createHash('sha256').update(`account:${name}`).digest().subarray(0, 8);
const u128 = (b: Buffer, o: number) => b.readBigUInt64LE(o) + (b.readBigUInt64LE(o + 8) << 64n);
const key = (b: Buffer, o: number) => new PublicKey(b.subarray(o, o + 32)).toBase58();
/** Token symbols in pool names, with GMTrade's wrapped-token prefix removed. */
export function tokenSymbol(name: string) {
  return /^W(SOL|BTC|ETH|GMX|PUMP)$/.test(name) ? name.slice(1) : name;
}

export type MarketRow = {
  address: string;
  name: string;
  base: string;
  quote: string;
  marketToken: string;
  index: string;
  long: string;
  short: string;
  longSymbol: string;
  shortSymbol: string;
  enabled: boolean;
  closed: boolean;
  maxLeverage: number;
  data: string;
};
/**
 * Byte offsets of the zero-copy `Market` account (IDL 0.11.0, 9,176 bytes): flags at 10,
 * name[64] at 24, MarketMeta at 88, `config.min_collateral_factor` at 392.
 * Flag bits (gmsol-utils `MarketFlag`): 0 enabled, 5 closed.
 */
export function decodeMarket(address: string, data: Buffer): MarketRow {
  if (data.length !== 9176 || !data.subarray(0, 8).equals(discriminator('Market')))
    throw new Error('unexpected GMTrade market layout');
  const name = data.subarray(24, 88).toString('utf8').replace(/\0+$/, '');
  const match = /^([A-Z0-9]+)\/([A-Z0-9]+)\[([A-Z0-9]+)-([A-Z0-9]+)\]$/.exec(name);
  if (!match) throw new Error(`unrecognised GMTrade market name ${name}`);
  const minCollateral = u128(data, 392);
  return {
    address,
    name,
    base: match[1]!,
    quote: match[2]!,
    marketToken: key(data, 88),
    index: key(data, 120),
    long: key(data, 152),
    short: key(data, 184),
    longSymbol: tokenSymbol(match[3]!),
    shortSymbol: tokenSymbol(match[4]!),
    enabled: (data[10]! & 1) === 1,
    closed: (data[10]! & 32) === 32,
    maxLeverage: minCollateral > 0n ? Math.floor(Number(UNIT) / Number(minCollateral)) : 0,
    data: data.toString('base64'),
  };
}

type Snapshot = {
  markets: MarketRow[];
  mints: Map<string, { decimals: number; supply: bigint }>;
  vis: { address: string; data: string }[];
};
let snapshotCache: { at: number; promise: Promise<Snapshot> } | undefined;
/** Account addresses only: the market and virtual-inventory sets change rarely. */
async function scan(name: string) {
  return (
    await withScanConnection(RPC, (c) =>
      c.getProgramAccounts(PROGRAM, {
        commitment: 'confirmed',
        dataSlice: { offset: 0, length: 0 },
        filters: [{ memcmp: { offset: 0, bytes: bs58.encode(discriminator(name)) } }],
      }),
    )
  ).map((a) => a.pubkey);
}
let addressCache:
  { at: number; promise: Promise<{ markets: PublicKey[]; vis: PublicKey[] }> } | undefined;
/** Program-account scans run at most every 10 minutes; live state is read by address. */
function addresses() {
  if (addressCache && Date.now() - addressCache.at < 600_000) return addressCache.promise;
  const entry = {
    at: Date.now(),
    promise: Promise.all([scan('Market'), scan('VirtualInventory')]).then(([markets, vis]) => ({
      markets,
      vis,
    })),
  };
  addressCache = entry;
  entry.promise.catch(() => {
    if (addressCache === entry) addressCache = undefined;
  });
  return entry.promise;
}
async function readMany(keys: PublicKey[]) {
  const conn = await mainnetConnection(RPC);
  const out: { pubkey: PublicKey; account: { owner: PublicKey; data: Buffer } }[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100);
    const infos = await conn.getMultipleAccountsInfo(batch, 'confirmed');
    infos.forEach((info, j) => {
      if (info)
        out.push({
          pubkey: batch[j]!,
          account: { owner: info.owner, data: Buffer.from(info.data) },
        });
    });
  }
  return out;
}
/** Live pool state (15-second cache, errors evicted). */
export function snapshot(): Promise<Snapshot> {
  if (snapshotCache && Date.now() - snapshotCache.at < 15_000) return snapshotCache.promise;
  const entry = {
    at: Date.now(),
    promise: (async () => {
      const known = await addresses();
      const [rawMarkets, rawVis] = await Promise.all([
        readMany(known.markets),
        readMany(known.vis),
      ]);
      const markets = rawMarkets
        .filter((a) => a.account.owner.equals(PROGRAM))
        .map((a) => decodeMarket(a.pubkey.toBase58(), Buffer.from(a.account.data)));
      if (!markets.length) throw new Error('GMTrade markets unavailable');
      const mintKeys = [
        ...new Set(markets.flatMap((m) => [m.marketToken, m.index, m.long, m.short])),
      ];
      const conn = await mainnetConnection(RPC);
      const mints = new Map<string, { decimals: number; supply: bigint }>();
      for (let i = 0; i < mintKeys.length; i += 100) {
        const batch = mintKeys.slice(i, i + 100);
        const infos = await conn.getMultipleAccountsInfo(batch.map((k) => new PublicKey(k)));
        infos.forEach((info, j) => {
          if (!info || info.owner.toBase58() !== TOKEN_PROGRAM || info.data.length < 82) return;
          const d = Buffer.from(info.data);
          mints.set(batch[j]!, { decimals: d[44]!, supply: d.readBigUInt64LE(36) });
        });
      }
      return {
        markets,
        mints,
        vis: rawVis
          .filter((a) => a.account.owner.equals(PROGRAM))
          .map((a) => ({
            address: a.pubkey.toBase58(),
            data: Buffer.from(a.account.data).toString('base64'),
          })),
      };
    })(),
  };
  snapshotCache = entry;
  entry.promise.catch(() => {
    if (snapshotCache === entry) snapshotCache = undefined;
  });
  return entry.promise;
}

function symbolOfToken(snap: Snapshot, token: string): string | null {
  if (token === USDC) return 'USDC';
  if (token === USDT) return 'USDT';
  if (token === WSOL) return 'SOL';
  const asIndex = snap.markets.find((m) => m.index === token && m.quote === 'USD');
  if (asIndex) return asIndex.base;
  const asLong = snap.markets.find((m) => m.long === token);
  if (asLong) return asLong.longSymbol;
  const asShort = snap.markets.find((m) => m.short === token);
  return asShort ? asShort.shortSymbol : null;
}
/** Pyth exponent price to a GMX unit price (USD per smallest token unit, 20 decimals). */
export function unitPrice(value: bigint, expo: number, tokenDecimals: number): bigint {
  const shift = 20 - tokenDecimals + expo;
  return shift >= 0 ? value * 10n ** BigInt(shift) : value / 10n ** BigInt(-shift);
}
export function unitToUsd(unit: bigint, tokenDecimals: number): number {
  return (Number(unit) * 10 ** tokenDecimals) / 1e20;
}
export function usdToUnit(usd: number, tokenDecimals: number): bigint {
  if (!Number.isFinite(usd) || usd <= 0) throw new Error('invalid GMTrade price');
  return (BigInt(Math.round(usd * 1e8)) * 10n ** 12n) / 10n ** BigInt(tokenDecimals);
}
export const valueToUsd = (v: bigint) => Number(v / 10n ** 8n) / 1e12;
export const usdToValue = (usd: number) => BigInt(Math.round(usd * 1e6)) * 10n ** 14n;

type TokenPrice = { min: bigint; max: bigint; usd: number; publishTime: number };
async function tokenPrices(snap: Snapshot) {
  const tokens = [...new Set(snap.markets.flatMap((m) => [m.index, m.long, m.short]))];
  const symbols = new Map(tokens.map((t) => [t, symbolOfToken(snap, t)]));
  const ids = await feedIds([...new Set([...symbols.values()].filter((s): s is string => !!s))]);
  const live = await pushPrices(await mainnetConnection(RPC), [...ids.values()]);
  const out = new Map<string, TokenPrice>();
  for (const t of tokens) {
    const feed = ids.get(symbols.get(t) ?? '');
    const p: PushPrice | undefined = feed ? live.get(feed) : undefined;
    const decimals = snap.mints.get(t)?.decimals;
    if (!p || decimals == null || p.conf >= p.price) continue;
    out.set(t, {
      min: unitPrice(p.price - p.conf, p.expo, decimals),
      max: unitPrice(p.price + p.conf, p.expo, decimals),
      usd: Number(p.price) * 10 ** p.expo,
      publishTime: p.publishTime,
    });
  }
  return out;
}
async function withSimulator<T>(
  snap: Snapshot,
  prices: Map<string, TokenPrice>,
  fn: (sim: Sdk.Simulator, gm: Bg) => T,
): Promise<T> {
  const gm = await loadSdk();
  const graph = new gm.MarketGraph({
    swap_estimation_params: { value: UNIT, base_cost: 0n },
    max_steps: 5,
  });
  try {
    for (const m of snap.markets) {
      const supply = snap.mints.get(m.marketToken)?.supply;
      if (supply != null) graph.insert_market_from_base64(m.data, supply);
    }
    for (const v of snap.vis) graph.insert_vi_from_base64(v.address, v.data, true);
    const sim = graph.to_simulator();
    try {
      for (const [t, p] of prices) sim.insert_price(t, { min: p.min, max: p.max });
      return fn(sim, gm);
    } finally {
      sim.free();
    }
  } finally {
    graph.free();
  }
}
const pricesFor = (m: MarketRow, prices: Map<string, TokenPrice>) => {
  const [i, l, s] = [prices.get(m.index), prices.get(m.long), prices.get(m.short)];
  if (!i || !l || !s) return null;
  return {
    index_token: { min: i.min, max: i.max },
    long_token: { min: l.min, max: l.max },
    short_token: { min: s.min, max: s.max },
  };
};
function symbolOf(market: string) {
  const s = market
    .trim()
    .toUpperCase()
    .replace(/[-/].*$/, '');
  if (!/^[A-Z0-9]{1,16}$/.test(s)) throw new Error('unknown GMTrade market');
  return s;
}
/** Pools for a symbol that accept USDC collateral without a swap and are open now. */
function tradablePools(snap: Snapshot, market: string) {
  const base = symbolOf(market);
  const pools = snap.markets.filter((m) => m.base === base && m.quote === 'USD');
  if (!pools.length) throw new Error('unknown GMTrade market');
  const open = pools.filter((m) => m.enabled && !m.closed && (m.long === USDC || m.short === USDC));
  if (!open.length)
    throw new Error('GMTrade market is closed or has no open USDC-collateral pool right now');
  return open;
}

export async function perpMarkets() {
  const snap = await snapshot();
  const prices = await tokenPrices(snap);
  const bySymbol = new Map<string, MarketRow[]>();
  for (const m of snap.markets)
    if (m.enabled && m.quote === 'USD') bySymbol.set(m.base, [...(bySymbol.get(m.base) ?? []), m]);
  return [...bySymbol.entries()].map(([base, pools]) => {
    const usable = pools.filter((m) => m.long === USDC || m.short === USDC);
    return {
      market: base,
      name: `${base}/USD`,
      pools: pools.map((m) => m.name),
      markPrice: prices.get(pools[0]!.index)?.usd ?? null,
      maxLeverage: Math.max(1, ...usable.map((m) => m.maxLeverage)),
      status: usable.some((m) => !m.closed) ? 'open' : 'closed',
      priced: prices.has(pools[0]!.index),
      collateral: 'USDC',
    };
  });
}
export async function price(market: string) {
  const snap = await snapshot();
  const pool = snap.markets.find((m) => m.base === symbolOf(market) && m.quote === 'USD');
  if (!pool) throw new Error('unknown GMTrade market');
  const p = (await tokenPrices(snap)).get(pool.index);
  if (!p) throw new Error('GMTrade reference price unavailable or stale');
  return p.usd;
}
export async function funding(market: string) {
  const snap = await snapshot();
  const prices = await tokenPrices(snap);
  const pools = tradablePools(snap, market);
  const perHour = (v: bigint) => (Number(v) / 1e20) * 3600;
  return withSimulator(snap, prices, (sim) => ({
    market: symbolOf(market),
    kind: 'funding-and-borrow' as const,
    pools: pools.flatMap((m) => {
      const p = pricesFor(m, prices),
        model = sim.get_market(m.marketToken);
      if (!p || !model) return [];
      try {
        const s = model.status({ prices: p });
        return [
          {
            pool: m.name,
            fundingRatePerHourLong: perHour(s.funding_rate_per_second_for_long),
            fundingRatePerHourShort: perHour(s.funding_rate_per_second_for_short),
            borrowRatePerHourLong: perHour(s.borrowing_rate_per_second_for_long),
            borrowRatePerHourShort: perHour(s.borrowing_rate_per_second_for_short),
            openInterestUsdLong: valueToUsd(s.open_interest_for_long),
            openInterestUsdShort: valueToUsd(s.open_interest_for_short),
          },
        ];
      } finally {
        model.free();
      }
    }),
    note: 'Rates are fractions of position size per hour from the SDK market model at the Pyth reference price. Funding is paid between longs and shorts; borrow is paid to the pool.',
  }));
}

type PoolQuote = {
  pool: MarketRow;
  baseUnits: number;
  entryPrice: number;
  fee: number;
  liquidationPrice: number | null;
  indexDecimals: number;
};
function simulateIncrease(
  sim: Sdk.Simulator,
  m: MarketRow,
  prices: Map<string, TokenPrice>,
  snap: Snapshot,
  input: OpenInput,
): PoolQuote {
  const p = pricesFor(m, prices);
  const indexDecimals = snap.mints.get(m.index)?.decimals;
  if (!p || indexDecimals == null) throw new Error('GMTrade reference price unavailable or stale');
  const size = usdToValue(input.usd * input.leverage),
    amount = BigInt(Math.round(input.usd * 1e6));
  const model = sim.get_market(m.marketToken);
  if (!model) throw new Error('GMTrade market model unavailable');
  try {
    const s = model.status({ prices: p });
    const liquidity = input.side === 'long' ? s.liquidity_for_long : s.liquidity_for_short;
    if (liquidity < size) throw new Error('insufficient GMTrade pool liquidity for this size');
  } finally {
    model.free();
  }
  const out = sim.simulate_order(
    {
      kind: 'MarketIncrease',
      params: { market_token: m.marketToken, is_long: input.side === 'long', size, amount },
      collateral_or_swap_out_token: USDC,
      pay_token: USDC,
    },
    null,
  );
  try {
    const position = out.position_model();
    if (!position) throw new Error('GMTrade simulation returned no position');
    try {
      const tokens = position.size_in_tokens(),
        collateral = position.collateral_amount();
      const status = position.status(p);
      const baseUnits = Number(tokens) / 10 ** indexDecimals;
      if (!(baseUnits > 0)) throw new Error('GMTrade simulation returned no size');
      return {
        pool: m,
        baseUnits,
        entryPrice: valueToUsd(position.size()) / baseUnits,
        fee: input.usd - Number(collateral) / 1e6,
        liquidationPrice:
          status.liquidation_price == null
            ? null
            : unitToUsd(status.liquidation_price, indexDecimals),
        indexDecimals,
      };
    } finally {
      position.free();
    }
  } finally {
    out.free();
  }
}
async function quoteWithPool(input: OpenInput) {
  if (!['long', 'short'].includes(input.side)) throw new Error('invalid side');
  if (!Number.isFinite(input.usd) || input.usd <= 0) throw new Error('invalid usd');
  const snap = await snapshot();
  const pools = tradablePools(snap, input.market);
  const maxLeverage = Math.max(...pools.map((m) => m.maxLeverage));
  if (!Number.isFinite(input.leverage) || input.leverage < 1 || input.leverage > maxLeverage)
    throw new Error('invalid leverage for market');
  const prices = await tokenPrices(snap);
  const quotes = await withSimulator(snap, prices, (sim) =>
    pools.flatMap((m) => {
      if (input.leverage > m.maxLeverage) return [];
      try {
        return [simulateIncrease(sim, m, prices, snap, input)];
      } catch {
        return [];
      }
    }),
  );
  const effective = (q: PoolQuote) =>
    q.entryPrice + ((input.side === 'long' ? 1 : -1) * q.fee) / q.baseUnits;
  quotes.sort((a, b) =>
    input.side === 'long' ? effective(a) - effective(b) : effective(b) - effective(a),
  );
  const best = quotes[0];
  if (!best)
    throw new Error('insufficient GMTrade pool liquidity or reference price for this size');
  const mark = prices.get(best.pool.index)!;
  return {
    best,
    mark,
    quote: {
      market: best.pool.base,
      pool: best.pool.name,
      side: input.side,
      collateralUsd: input.usd,
      leverage: input.leverage,
      baseUnits: best.baseUnits,
      notionalUsd: input.usd * input.leverage,
      entryPrice: best.entryPrice,
      worstPrice:
        best.entryPrice *
        (1 + ((input.side === 'long' ? 1 : -1) * slippage(input.slippageBps)) / 10_000),
      fee: best.fee,
      feeRate: best.fee / (input.usd * input.leverage),
      feeBasis:
        'SDK execution simulation: position open fee (and any builder fee) taken from collateral; price impact is in the entry price',
      liquidity: { kind: 'gmx-pool', depthChecked: true },
      liquidationPrice: best.liquidationPrice,
      liquidationBasis:
        'SDK position model at the reference price; excludes future funding and borrow',
      referencePrice: mark.usd,
      priceSource: 'pyth-push-oracle',
      priceBasis:
        'Pyth push-oracle reference. GMTrade keepers execute at their Chainlink Data Streams price within the acceptable price.',
      collateralNote:
        'USDC collateral is paid from the wallet with the order. The wallet also needs SOL for the keeper execution fee and account rent.',
      platformFee: feeLine(0, '0', null, 'not_applied'),
      cluster: 'mainnet-beta' as const,
    },
  };
}
export async function perpQuote(input: OpenInput) {
  return (await quoteWithPool(input)).quote;
}

function positionAddress(owner: string, m: MarketRow, collateral: string, isLong: boolean) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('position'),
      STORE.toBuffer(),
      new PublicKey(owner).toBuffer(),
      new PublicKey(m.marketToken).toBuffer(),
      new PublicKey(collateral).toBuffer(),
      Buffer.from([isLong ? 1 : 2]),
    ],
    PROGRAM,
  )[0];
}
/**
 * Raw `Position` fields (IDL 0.11.0): owner at 56, market token 88, collateral token 120,
 * kind (1 long, 2 short) at 42, size in tokens u128 at 184, collateral u128 at 200,
 * size in USD u128 at 216.
 */
export function decodePosition(data: Buffer) {
  if (!data.subarray(0, 8).equals(discriminator('Position')))
    throw new Error('unexpected GMTrade position layout');
  return {
    kind: data[42]!,
    owner: key(data, 56),
    marketToken: key(data, 88),
    collateralToken: key(data, 120),
    sizeInTokens: u128(data, 184),
    collateralAmount: u128(data, 200),
    sizeInUsd: u128(data, 216),
  };
}
async function ownerPositions(owner: string) {
  const snap = await snapshot();
  const candidates = snap.markets.flatMap((m) =>
    [...new Set([m.long, m.short])].flatMap((collateral) =>
      [true, false].map((isLong) => ({
        m,
        collateral,
        isLong,
        address: positionAddress(owner, m, collateral, isLong),
      })),
    ),
  );
  const conn = await mainnetConnection(RPC);
  const rows: ((typeof candidates)[number] & {
    data: Buffer;
    raw: ReturnType<typeof decodePosition>;
  })[] = [];
  for (let i = 0; i < candidates.length; i += 100) {
    const batch = candidates.slice(i, i + 100);
    const infos = await conn.getMultipleAccountsInfo(batch.map((c) => c.address));
    infos.forEach((info, j) => {
      if (!info || !info.owner.equals(PROGRAM)) return;
      const data = Buffer.from(info.data),
        raw = decodePosition(data);
      if (raw.owner !== owner || raw.sizeInUsd === 0n) return;
      rows.push({ ...batch[j]!, data, raw });
    });
  }
  return { snap, rows };
}
export async function positions(owner: string, _options?: AccountInput) {
  owner = walletKey(owner, 'GMTRADE_AUTHORITY');
  const { snap, rows } = await ownerPositions(owner);
  if (!rows.length) return [];
  const prices = await tokenPrices(snap);
  return withSimulator(snap, prices, (sim, gm) =>
    rows.map(({ m, address, raw, data }) => {
      const decimals = snap.mints.get(m.index)?.decimals ?? 0;
      const collateralDecimals = snap.mints.get(raw.collateralToken)?.decimals ?? 6;
      const baseUnits = Number(raw.sizeInTokens) / 10 ** decimals;
      let status: Sdk.PositionStatus | null = null;
      const p = pricesFor(m, prices),
        model = sim.get_market(m.marketToken);
      if (p && model) {
        const position = gm.Position.decode_from_base64(data.toString('base64'));
        const pm = position.to_model(model);
        try {
          status = pm.status(p);
        } catch {
          status = null;
        } finally {
          pm.free();
          position.free();
        }
      }
      model?.free();
      return {
        market: m.base,
        pool: m.name,
        position: address.toBase58(),
        side: raw.kind === 1 ? ('long' as const) : ('short' as const),
        collateralToken: raw.collateralToken,
        collateral: Number(raw.collateralAmount) / 10 ** collateralDecimals,
        baseUnits,
        sizeUsd: valueToUsd(raw.sizeInUsd),
        entryPrice: status
          ? unitToUsd(status.entry_price, decimals)
          : valueToUsd(raw.sizeInUsd) / baseUnits,
        markPrice: prices.get(m.index)?.usd ?? null,
        unrealizedPnlUsd: status ? Number(status.pending_pnl) / 1e20 : null,
        liquidationPrice:
          status?.liquidation_price == null ? null : unitToUsd(status.liquidation_price, decimals),
        cluster: 'mainnet-beta' as const,
      };
    }),
  );
}

type OrderSpec = { kind: Sdk.CreateOrderKind; params: Sdk.CreateOrderParams };
/** Builds exactly one create-order transaction with the owner as its only signer. */
async function orderTransaction(
  owner: string,
  m: MarketRow,
  specs: OrderSpec[],
  tokens: { collateral: string; pay?: string; receive?: string },
) {
  const gm = await loadSdk();
  const { blockhash } = await (await mainnetConnection(RPC)).getLatestBlockhash('confirmed');
  const options: Sdk.CreateOrderOptions = {
    recent_blockhash: blockhash,
    payer: owner,
    collateral_or_swap_out_token: tokens.collateral,
    hints: new Map([[m.marketToken, { long_token: m.long, short_token: m.short }]]),
    ...(tokens.pay ? { pay_token: tokens.pay } : {}),
    ...(tokens.receive ? { receive_token: tokens.receive } : {}),
  };
  const builders = specs.map((s) => gm.create_orders_builder(s.kind, [s.params], options));
  const first = builders[0]!;
  for (const b of builders.slice(1)) {
    first.merge(b);
    b.free();
  }
  // build_with_options consumes the builder; it must not be freed afterwards.
  const group = first.build_with_options(null, { recent_blockhash: blockhash });
  const phases = group.serialize();
  group.free();
  const flat = phases.flat();
  if (flat.length !== 1)
    throw new Error('GMTrade order needs more than one transaction; not supported by this flow');
  const tx = VersionedTransaction.deserialize(Uint8Array.from(flat[0]!));
  const keys = tx.message.staticAccountKeys;
  if (tx.message.addressTableLookups.length)
    throw new Error('unexpected lookup table in GMTrade order');
  for (const ix of tx.message.compiledInstructions)
    if (!ALLOWED_PROGRAMS.has(keys[ix.programIdIndex]?.toBase58() ?? ''))
      throw new Error('unexpected program in GMTrade order');
  return tx;
}
const EXECUTION_NOTE =
  'This transaction creates a GMTrade order and escrows its collateral. A GMTrade keeper executes it at the Chainlink Data Streams price within the acceptable price, or cancels it and refunds the escrow; a confirmed order is not a fill.';

export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner ?? input.authority, 'GMTRADE_AUTHORITY');
  const { best, quote } = await quoteWithPool(input);
  const isLong = input.side === 'long';
  const tx = await orderTransaction(
    owner,
    best.pool,
    [
      {
        kind: 'MarketIncrease',
        params: {
          market_token: best.pool.marketToken,
          is_long: isLong,
          size: usdToValue(input.usd * input.leverage),
          amount: BigInt(Math.round(input.usd * 1e6)),
          acceptable_price: usdToUnit(quote.worstPrice, best.indexDecimals),
        },
      },
    ],
    { collateral: USDC, pay: USDC },
  );
  return {
    venue: id,
    market: quote.market,
    pool: quote.pool,
    quote,
    acceptablePrice: quote.worstPrice,
    execution: 'keeper' as const,
    message: EXECUTION_NOTE,
    ...(await prepareUnsigned(tx, owner, RPC)),
  };
}

async function onePosition(owner: string, input: CloseInput) {
  const { snap, rows } = await ownerPositions(owner);
  const base = symbolOf(input.market);
  const matches = rows.filter(
    (r) => r.m.base === base && (!input.position || r.address.toBase58() === input.position),
  );
  if (!matches.length) throw new Error('no open GMTrade position in the requested market');
  if (matches.length > 1)
    throw new Error('specify position: more than one GMTrade position in this market');
  const row = matches[0]!;
  const prices = await tokenPrices(snap);
  const mark = prices.get(row.m.index);
  if (!mark) throw new Error('GMTrade reference price unavailable or stale');
  return {
    row,
    side: row.raw.kind === 1 ? ('long' as const) : ('short' as const),
    mark: mark.usd,
    decimals: snap.mints.get(row.m.index)?.decimals ?? 0,
  };
}
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner ?? input.authority, 'GMTRADE_AUTHORITY');
  const { row, side, mark, decimals } = await onePosition(owner, input);
  // Closing a long sells: accept no less than mark × (1 − slippage); a short close buys.
  const bound = mark * (1 + ((side === 'long' ? -1 : 1) * slippage(input.slippageBps)) / 10_000);
  const tx = await orderTransaction(
    owner,
    row.m,
    [
      {
        kind: 'MarketDecrease',
        params: {
          market_token: row.m.marketToken,
          is_long: side === 'long',
          size: row.raw.sizeInUsd,
          amount: row.raw.collateralAmount,
          acceptable_price: usdToUnit(bound, decimals),
        },
      },
    ],
    { collateral: row.raw.collateralToken, receive: row.raw.collateralToken },
  );
  return {
    venue: id,
    market: row.m.base,
    pool: row.m.name,
    position: row.address.toBase58(),
    side,
    reduceOnly: true,
    entirePosition: true,
    acceptablePrice: bound,
    execution: 'keeper' as const,
    message: EXECUTION_NOTE,
    ...(await prepareUnsigned(tx, owner, RPC)),
  };
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner ?? input.authority, 'GMTRADE_AUTHORITY');
  const { row, side, mark, decimals } = await onePosition(owner, input);
  const legs = triggers(input, side, mark);
  const bps = slippage(input.slippageBps);
  const specs: OrderSpec[] = legs.map((leg) => {
    const trigger = Number(leg.triggerPrice);
    const bound = trigger * (1 + ((side === 'long' ? -1 : 1) * bps) / 10_000);
    return {
      // GMX: a take profit is a limit decrease, a stop loss a stop-loss decrease.
      kind: leg.requestType === 'tp' ? 'LimitDecrease' : 'StopLossDecrease',
      params: {
        market_token: row.m.marketToken,
        is_long: side === 'long',
        size: row.raw.sizeInUsd,
        amount: row.raw.collateralAmount,
        trigger_price: usdToUnit(trigger, decimals),
        acceptable_price: usdToUnit(bound, decimals),
      },
    };
  });
  const tx = await orderTransaction(owner, row.m, specs, {
    collateral: row.raw.collateralToken,
    receive: row.raw.collateralToken,
  });
  return {
    venue: id,
    market: row.m.base,
    pool: row.m.name,
    position: row.address.toBase58(),
    triggers: legs,
    reduceOnly: true,
    sizePercent: 100,
    execution: 'keeper' as const,
    message:
      'Creates GMTrade trigger orders for the whole position. Keepers execute them when the Chainlink Data Streams price crosses the trigger; an order left after the position closes is cancelled.',
    ...(await prepareUnsigned(tx, owner, RPC)),
  };
}

/** Wallet balances GMTrade needs; it has no venue account to open first. */
export async function walletFunding(owner: string) {
  owner = walletKey(owner, 'GMTRADE_AUTHORITY');
  const conn = await mainnetConnection(RPC);
  const [lamports, tokens] = await Promise.all([
    conn.getBalance(new PublicKey(owner), 'confirmed'),
    conn.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(USDC) }),
  ]);
  const usdc = tokens.value.reduce(
    (sum, a) => sum + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0),
    0,
  );
  return { sol: lamports / 1e9, usdc };
}
