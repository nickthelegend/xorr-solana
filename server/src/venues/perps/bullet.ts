/** Bullet Solana extension: canonical mainnet REST + schema-pinned Ed25519 payloads. */
import { createHash, randomBytes } from 'node:crypto';
import {
  walletKey,
  slippage,
  triggers,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
  type AccountInput,
} from './shared.js';
import {
  publicJson,
  positive,
  fresh,
  bookQuote,
  lotText,
  type MessageCandidate,
} from './public-api.js';
export const id = 'bullet',
  label = 'Bullet',
  signing = 'message' as const;
export const API = 'https://tradingapi.bullet.xyz';
// Live /rollup/schema on Nov 12. The TP/SL struct differs from the prose signing guide.
const SCHEMA_HASH = '3e61c63191d44a739a697df60b7a3ec3aa851b082eaf1c4adeb8cb792813b062';
type Symbol = {
  marketId: number;
  symbol: string;
  baseAsset: string;
  status: string;
  contractType: string;
  makerFeeBps: string[];
  takerFeeBps: string[];
  filters: { filterType: string; stepSize?: string; minQty?: string; tickSize?: string }[];
};
type Bracket = {
  symbol: string;
  brackets: { initialLeverage: number; notionalFloor: number; notionalCap: number }[];
};
const info = () =>
  publicJson<{ symbols: Symbol[]; chainHash: string }>(
    `${API}/fapi/v1/exchangeInfo`,
    undefined,
    15_000,
  );
const brackets = () => publicJson<Bracket[]>(`${API}/fapi/v1/leverageBracket`, undefined, 15_000);
async function marketOf(value: string) {
  const [i, bs] = await Promise.all([info(), brackets()]);
  const m = i.symbols.find(
    (m) => (m.baseAsset === value || m.symbol === value) && /Perp$/.test(m.contractType),
  );
  if (!m || m.status !== 'TRADING') throw new Error('unknown or paused Bullet perpetual market');
  const b = bs.find((b) => b.symbol === m.symbol);
  if (!b?.brackets.length) throw new Error('Live Bullet leverage brackets unavailable');
  return { m, b, chainHash: i.chainHash };
}
type Mark = {
  symbol: string;
  markPrice: string;
  lastFundingRate: string;
  nextFundingTime: number;
  time: number;
};
const marks = () => publicJson<Mark[]>(`${API}/fapi/v1/premiumIndex`, undefined, 3000);
export async function perpMarkets() {
  const [i, bs, ps] = await Promise.all([info(), brackets(), marks()]);
  return i.symbols
    .filter((m) => /Perp$/.test(m.contractType) && m.status === 'TRADING')
    .map((m) => ({
      market: m.baseAsset,
      name: m.symbol,
      markPrice: ps.find((p) => p.symbol === m.symbol)
        ? Number(ps.find((p) => p.symbol === m.symbol)!.markPrice)
        : null,
      maxLeverage: Math.max(
        ...(bs.find((b) => b.symbol === m.symbol)?.brackets.map((b) => b.initialLeverage) ?? []),
      ),
      takerFeeRate: Number(m.takerFeeBps[0]) / 10_000,
      makerFeeRate: Number(m.makerFeeBps[0]) / 10_000,
    }));
}
export async function price(market: string) {
  const { m } = await marketOf(market),
    p = (await marks()).find((p) => p.symbol === m.symbol);
  if (!p) throw new Error('Live Bullet mark unavailable');
  fresh(p.time);
  return positive(p.markPrice);
}
export async function funding(market: string) {
  const { m } = await marketOf(market),
    p = (await marks()).find((p) => p.symbol === m.symbol);
  if (!p) throw new Error('Live Bullet funding unavailable');
  fresh(p.time);
  return {
    market: m.baseAsset,
    rate: Number(p.lastFundingRate),
    nextFundingTime: p.nextFundingTime,
  };
}
export async function perpQuote(input: OpenInput) {
  const [{ m, b }, mark] = await Promise.all([marketOf(input.market), price(input.market)]);
  const book = await publicJson<{ bids: [string, string][]; asks: [string, string][]; E: number }>(
    `${API}/fapi/v1/depth?symbol=${encodeURIComponent(m.symbol)}&limit=100`,
  );
  fresh(book.E, 0.001); // Bullet book event timestamps are microseconds.
  const tier = b.brackets.find(
    (b) =>
      input.usd * input.leverage >= b.notionalFloor && input.usd * input.leverage < b.notionalCap,
  );
  if (!tier) throw new Error('order size exceeds Bullet bracket');
  const lot = positive(m.filters.find((f) => f.filterType === 'LOT_SIZE')?.stepSize);
  return bookQuote(input, {
    market: m.baseAsset,
    mark,
    maxLeverage: tier.initialLeverage,
    lot,
    minNotional: positive(m.filters.find((f) => f.filterType === 'LOT_SIZE')?.minQty) * mark,
    feeRate: Number(m.takerFeeBps[0]) / 10_000,
    bids: book.bids,
    asks: book.asks,
  });
}
export async function positions(owner: string, _options?: AccountInput) {
  walletKey(owner, 'BULLET_AUTHORITY');
  const result = await publicJson<{
    positions: {
      symbol: string;
      liquidationPrice: string;
      position: { size: string; costOfTrades: string };
    }[];
  }>(`${API}/api/v1/account?address=${owner}`).catch((e: Error) => {
    // Bullet answers an address with no account with HTTP 404: no positions.
    if (/HTTP 404/.test(e.message)) return { positions: [] };
    throw e;
  });
  return result.positions
    .filter((p) => Number(p.position.size) !== 0)
    .map((p) => ({
      market: p.symbol.replace(/-USD$/, ''),
      side: Number(p.position.size) > 0 ? 'long' : 'short',
      baseUnits: Math.abs(Number(p.position.size)),
      liquidationPrice: Number(p.liquidationPrice),
      unrealizedPnlUsd: null,
    }));
}
function uint(n: bigint | number, bytes: number) {
  let value = BigInt(n);
  const b = Buffer.alloc(bytes);
  if (value < 0n || value >= 1n << BigInt(bytes * 8)) throw new Error('invalid Bullet integer');
  for (let i = 0; i < bytes; i++) {
    b[i] = Number(value & 255n);
    value >>= 8n;
  }
  return b;
}
/** rust_decimal flags, high, low, middle limbs. No floating point encoding. */
export function decimal(value: string) {
  if (!/^\d+(\.\d{1,12})?$/.test(value)) throw new Error('invalid Bullet decimal');
  const [whole, part = ''] = value.split('.'),
    n = BigInt(whole! + part);
  if (n >= 1n << 96n) throw new Error('invalid Bullet decimal range');
  return Buffer.concat([
    uint(part.length << 16, 4),
    uint(n >> 64n, 4),
    uint(n & 0xffffffffn, 4),
    uint((n >> 32n) & 0xffffffffn, 4),
  ]);
}
async function candidate(
  owner: string,
  call: Buffer,
  chainHash: string,
  quote: MessageCandidate['quote'],
  clientOrderId: string,
): Promise<MessageCandidate> {
  const { schema } = await publicJson<{ schema: unknown }>(
    `${API}/rollup/schema`,
    undefined,
    15_000,
  );
  if (createHash('sha256').update(JSON.stringify(schema)).digest('hex') !== SCHEMA_HASH)
    throw new Error('Bullet schema changed; integration requires review');
  if (!/^0x[0-9a-f]{64}$/i.test(chainHash)) throw new Error('invalid Bullet chain hash');
  const domain = Buffer.from(chainHash.slice(2), 'hex'),
    timestamp = Date.now();
  const unsigned = Buffer.concat([
    call,
    uint(2, 1),
    uint(timestamp, 8),
    uint(0, 8),
    uint(1n << 48n, 16),
    uint(0, 1),
    domain.subarray(0, 8),
    uint(0, 1),
  ]);
  return {
    signing,
    venue: id,
    signWith: owner,
    message: Buffer.concat([uint(0, 1), unsigned, domain]).toString('base64'),
    endpoint: `${API}/tx/submit`,
    payload: { unsigned: unsigned.toString('base64') },
    quote,
    clientOrderId,
    expiresAt: timestamp + 30_000,
    simulation: 'unavailable',
  };
}
async function order(input: OpenInput, reduceOnly: boolean, baseUnits?: number) {
  const owner = walletKey(input.owner ?? input.authority, 'BULLET_AUTHORITY'),
    { m, chainHash } = await marketOf(input.market);
  const quote = reduceOnly ? null : await perpQuote(input),
    mark = await price(input.market);
  const size = baseUnits ?? quote!.baseUnits,
    buy = input.side === 'long';
  const bound = mark * (1 + ((buy ? 1 : -1) * slippage(input.slippageBps)) / 10_000);
  const tick = positive(m.filters.find((f) => f.filterType === 'PRICE_FILTER')?.tickSize);
  const limit = (buy ? Math.floor(bound / tick) : Math.ceil(bound / tick)) * tick;
  const clientOrderId = randomBytes(8).readBigUInt64LE().toString();
  const encoded = Buffer.concat([
    decimal(lotText(limit, tick)),
    decimal(lotText(size, positive(m.filters.find((f) => f.filterType === 'LOT_SIZE')?.stepSize))),
    uint(buy ? 0 : 1, 1),
    uint(3, 1),
    uint(reduceOnly ? 1 : 0, 1),
    uint(1, 1),
    uint(BigInt(clientOrderId), 8),
    uint(0, 1),
  ]);
  const call = Buffer.concat([
    uint(7, 1),
    uint(0, 1),
    uint(20, 1),
    uint(m.marketId, 2),
    uint(1, 4),
    encoded,
    uint(0, 1),
    uint(0, 1),
  ]);
  return candidate(owner, call, chainHash, quote, clientOrderId);
}
export const buildOpen = (input: OpenInput) => order(input, false);
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner ?? input.authority, 'BULLET_AUTHORITY'),
    p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Bullet position');
  return order(
    { ...input, owner, side: p.side === 'long' ? 'short' : 'long', usd: 1, leverage: 1 },
    true,
    p.baseUnits,
  );
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner ?? input.authority, 'BULLET_AUTHORITY'),
    p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Bullet position');
  triggers(input, p.side as 'long' | 'short', await price(input.market));
  const { m, chainHash } = await marketOf(input.market),
    tick = positive(m.filters.find((f) => f.filterType === 'PRICE_FILTER')?.tickSize);
  const leg = (price?: number) =>
    price == null
      ? uint(0, 1)
      : Buffer.concat([
          uint(1, 1),
          // Schema Tpsl: order_price, trigger_price, price_condition, order_type. Market-style IOC with protective limit.
          decimal(
            lotText(
              price *
                (p.side === 'long'
                  ? 1 - slippage(input.slippageBps) / 10_000
                  : 1 + slippage(input.slippageBps) / 10_000),
              tick,
            ),
          ),
          decimal(lotText(price, tick)),
          uint(0, 1),
          uint(3, 1),
        ]);
  const call = Buffer.concat([
    uint(7, 1),
    uint(0, 1),
    uint(25, 1),
    uint(m.marketId, 2),
    leg(input.takeProfit),
    leg(input.stopLoss),
    uint(0, 1),
    uint(0, 1),
  ]);
  return candidate(owner, call, chainHash, null, randomBytes(8).toString('hex'));
}
