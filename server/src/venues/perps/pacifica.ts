/** Pacifica mainnet REST. Only the user signs; builders never submit requests. */
import { randomUUID } from 'node:crypto';
import {
  walletKey,
  slippage,
  triggers,
  type AccountInput,
  type OpenInput,
  type CloseInput,
  type TriggerInput,
} from './shared.js';
import {
  publicJson,
  bookQuote,
  positive,
  fresh,
  lotText,
  canonicalJson,
  type MessageCandidate,
} from './public-api.js';
export const id = 'pacifica',
  label = 'Pacifica';
export const API = 'https://api.pacifica.fi/api/v1';
export const signing = 'message' as const;
type Market = {
  symbol: string;
  instrument_type: string;
  lot_size: string;
  tick_size: string;
  max_leverage: number;
  min_order_size: string;
  max_order_size: string;
  isolated_only: boolean;
};
type Price = {
  symbol: string;
  mark: string;
  funding: string;
  next_funding: string;
  timestamp: number;
};
async function read<T>(path: string, ttl = 0): Promise<T> {
  const response = await publicJson<{ success: boolean; data: T }>(`${API}${path}`, undefined, ttl);
  if (!response.success) throw new Error('Live Pacifica request rejected');
  return response.data;
}
const metadata = () => read<Market[]>('/info', 15_000);
const prices = () => read<Price[]>('/info/prices', 3_000);
async function marketOf(value: string) {
  const m = (await metadata()).find((m) => m.symbol === value && m.instrument_type === 'perpetual');
  if (!m) throw new Error('unknown Pacifica perpetual market');
  return m;
}
export async function perpMarkets() {
  const [markets, marks, fees] = await Promise.all([
    metadata(),
    prices(),
    read<{ level: number; maker_fee_rate: string; taker_fee_rate: string }[]>('/info/fees', 15_000),
  ]);
  const tier = fees.find((f) => f.level === 0);
  if (!tier) throw new Error('Live Pacifica base fees unavailable');
  return markets
    .filter((m) => m.instrument_type === 'perpetual')
    .map((m) => {
      const p = marks.find((p) => p.symbol === m.symbol);
      return {
        market: m.symbol,
        name: m.symbol,
        maxLeverage: m.max_leverage,
        markPrice: p ? positive(p.mark) : null,
        lotSize: positive(m.lot_size),
        takerFeeRate: Number(tier.taker_fee_rate),
        makerFeeRate: Number(tier.maker_fee_rate),
        isolatedOnly: m.isolated_only,
        observedAt: p?.timestamp ?? null,
      };
    });
}
export async function price(market: string) {
  await marketOf(market);
  const p = (await prices()).find((p) => p.symbol === market);
  if (!p) throw new Error('Live Pacifica mark unavailable');
  fresh(p.timestamp);
  return positive(p.mark);
}
export async function funding(market: string) {
  await marketOf(market);
  const p = (await prices()).find((p) => p.symbol === market);
  if (!p) throw new Error('Live Pacifica funding unavailable');
  fresh(p.timestamp);
  return {
    market,
    rate: Number(p.funding),
    nextRate: Number(p.next_funding),
    intervalSeconds: 3600,
  };
}
export async function perpQuote(input: OpenInput) {
  const [m, mark, fees, book] = await Promise.all([
    marketOf(input.market),
    price(input.market),
    read<{ level: number; taker_fee_rate: string }[]>('/info/fees', 15_000),
    read<{ l: { p: string; a: string }[][]; t: number }>(
      `/book?symbol=${encodeURIComponent(input.market)}`,
    ),
  ]);
  fresh(book.t);
  const fee = fees.find((f) => f.level === 0);
  if (!fee) throw new Error('Live Pacifica base fees unavailable');
  return bookQuote(input, {
    market: m.symbol,
    mark,
    maxLeverage: m.max_leverage,
    lot: positive(m.lot_size),
    minNotional: positive(m.min_order_size),
    maxNotional: positive(m.max_order_size),
    feeRate: Number(fee.taker_fee_rate),
    bids: book.l[0]!.map((l) => [l.p, l.a]),
    asks: book.l[1]!.map((l) => [l.p, l.a]),
  });
}
export async function positions(owner: string, _options?: AccountInput) {
  walletKey(owner, 'PACIFICA_AUTHORITY');
  const [rows, marks] = await Promise.all([
    read<
      {
        symbol: string;
        side: string;
        amount: string;
        entry_price: string;
        liquidation_price: string | null;
        margin?: string;
        isolated?: boolean;
        created_at?: number;
      }[]
    >(`/positions?account=${owner}`),
    prices(),
  ]);
  return rows.map((p) => {
    const mark = marks.find((m) => m.symbol === p.symbol);
    return {
      market: p.symbol,
      side: p.side === 'bid' ? 'long' : 'short',
      baseUnits: positive(p.amount),
      entryPrice: positive(p.entry_price),
      // Pacifica reports a non-positive liquidation price for cross positions that cannot be liquidated by price.
      liquidationPrice:
        p.liquidation_price == null || !(Number(p.liquidation_price) > 0)
          ? null
          : positive(p.liquidation_price),
      unrealizedPnlUsd: mark
        ? (positive(mark.mark) - positive(p.entry_price)) *
          positive(p.amount) *
          (p.side === 'bid' ? 1 : -1)
        : null,
      // For the position page (2026-11-19): the mark the P&L was taken at, when the position opened, and its margin
      // where it is isolated (a cross position's margin is the whole account's, which Pacifica reports as 0).
      markPrice: mark ? positive(mark.mark) : null,
      openedAt: typeof p.created_at === 'number' && p.created_at > 0 ? p.created_at : null,
      isolated: p.isolated === true,
      marginUsd: p.isolated === true && Number(p.margin) > 0 ? Number(p.margin) : null,
    };
  });
}
function candidate(
  owner: string,
  type: string,
  endpoint: string,
  data: Record<string, unknown>,
  quote: MessageCandidate['quote'],
): MessageCandidate {
  const timestamp = Date.now(),
    expiry_window = 30_000;
  return {
    signing,
    venue: id,
    signWith: owner,
    endpoint: `${API}${endpoint}`,
    message: Buffer.from(canonicalJson({ data, expiry_window, timestamp, type })).toString(
      'base64',
    ),
    payload: { ...data, account: owner, agent_wallet: null, timestamp, expiry_window },
    expiresAt: timestamp + expiry_window,
    quote,
    simulation: 'unavailable',
    clientOrderId: String(data.client_order_id ?? randomUUID()),
  };
}
export async function buildOpen(input: OpenInput) {
  const owner = walletKey(input.owner ?? input.authority, 'PACIFICA_AUTHORITY');
  const [q, m] = await Promise.all([perpQuote(input), marketOf(input.market)]);
  // This signed request sizes the position; it does not silently change the wallet's margin settings.
  return candidate(
    owner,
    'create_market_order',
    '/orders/create_market',
    {
      symbol: m.symbol,
      amount: lotText(q.baseUnits, positive(m.lot_size)),
      side: input.side === 'long' ? 'bid' : 'ask',
      slippage_percent: String(slippage(input.slippageBps) / 100),
      reduce_only: false,
      client_order_id: randomUUID(),
    },
    q,
  );
}
export async function buildClose(input: CloseInput) {
  const owner = walletKey(input.owner ?? input.authority, 'PACIFICA_AUTHORITY');
  const p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Pacifica position');
  const m = await marketOf(input.market);
  return candidate(
    owner,
    'create_market_order',
    '/orders/create_market',
    {
      symbol: m.symbol,
      amount: lotText(p.baseUnits, positive(m.lot_size)),
      side: p.side === 'long' ? 'ask' : 'bid',
      slippage_percent: String(slippage(input.slippageBps) / 100),
      reduce_only: true,
      client_order_id: randomUUID(),
    },
    null,
  );
}
export async function buildTpsl(input: TriggerInput) {
  const owner = walletKey(input.owner ?? input.authority, 'PACIFICA_AUTHORITY');
  const p = (await positions(owner)).find((p) => p.market === input.market);
  if (!p) throw new Error('no Pacifica position');
  triggers(input, p.side as 'long' | 'short', await price(input.market));
  const data: Record<string, unknown> = {
    symbol: input.market,
    side: p.side === 'long' ? 'bid' : 'ask',
  };
  if (input.takeProfit != null) data.take_profit = { stop_price: String(input.takeProfit) };
  if (input.stopLoss != null) data.stop_loss = { stop_price: String(input.stopLoss) };
  return candidate(owner, 'set_position_tpsl', '/positions/tpsl', data, null);
}
