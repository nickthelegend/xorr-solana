import { VersionedTransaction } from '@solana/web3.js';
import { z } from 'zod';
import { gate } from './compliance.js';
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

export const API = 'https://api.jup.ag/prediction/v1';
export const providers = ['polymarket', 'kalshi', 'bisonfi'] as const;
export type Provider = (typeof providers)[number];
const marketSchema = z
  .object({
    marketId: z.string(),
    provider: z.enum(providers),
    status: z.string(),
    tradable: z.boolean().optional(),
    pricing: z
      .object({
        buyYesPriceUsd: z.number().nullable().optional(),
        buyNoPriceUsd: z.number().nullable().optional(),
        sellYesPriceUsd: z.number().nullable().optional(),
        sellNoPriceUsd: z.number().nullable().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();
const eventSchema = z
  .object({ eventId: z.string(), category: z.string(), markets: z.array(marketSchema).optional() })
  .passthrough();
const positionSchema = z
  .object({
    pubkey: z.string(),
    ownerPubkey: z.string(),
    marketId: z.string(),
    isYes: z.boolean(),
    contractsMicro: z.string(),
    claimable: z.boolean(),
    claimed: z.boolean(),
  })
  .passthrough();
const buildSchema = z
  .object({
    transaction: z.string().nullable().optional(),
    message: z.string().optional(),
    order: z
      .object({
        contractsMicro: z.string().optional(),
        estimatedTotalFeeUsd: z.string().optional(),
        maxBuyPriceUsd: z.string().nullable().optional(),
        minSellPriceUsd: z.string().nullable().optional(),
        maxSlippageBps: z.number().nullable().optional(),
        slippageBps: z.number().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    execution: z.unknown().optional(),
    txMeta: z.unknown().optional(),
    settlement: z.string().nullable().optional(),
    executionModel: z.string().nullable().optional(),
  })
  .passthrough();

// One keyless lane for all discovery/build requests (documented 0.5 requests/sec).
let lane: Promise<unknown> = Promise.resolve();
let lastStarted = 0;
async function request(
  path: string,
  country: string | undefined,
  method = 'GET',
  body?: object,
): Promise<unknown> {
  gate('jupiter', country);
  const run = async () => {
    const key = process.env.JUPITER_API_KEY;
    if (!key) await new Promise((r) => setTimeout(r, Math.max(0, lastStarted + 2100 - Date.now())));
    lastStarted = Date.now();
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, {
        method,
        headers: {
          ...(key ? { 'x-api-key': key } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new PredictionError('Jupiter Prediction API unavailable', 502);
    }
    if (!response.ok) {
      // Do not forward arbitrary upstream bodies, headers, URLs or credential material.
      if (response.status === 401)
        throw new PredictionError('Setup required: JUPITER_API_KEY', 409);
      if ([403, 451].includes(response.status))
        throw new PredictionError(
          'Jupiter denied access; region/compliance restrictions may apply',
          451,
        );
      const error = (await response.json().catch(() => null)) as { code?: string } | null;
      if (error?.code === 'INSUFFICIENT_FUNDS')
        throw new PredictionError(
          'Setup required: PREDICT_TEST_OWNER (public wallet funded with SOL and USDC)',
          409,
        );
      if (error?.code === 'kalshi_buys_disabled')
        throw new PredictionError(
          'Kalshi buys are currently disabled by Jupiter (kalshi_buys_disabled)',
          409,
        );
      throw new PredictionError(
        `Jupiter Prediction request failed (HTTP ${response.status})`,
        response.status === 400 ? 400 : 502,
      );
    }
    return response.json();
  };
  const result = lane.then(run);
  lane = result.catch(() => undefined);
  return result;
}
export type Discovery = {
  provider?: Provider;
  category?: string;
  start?: number;
  end?: number;
  query?: string;
  filter?: string;
};
export async function events(input: Discovery, country?: string) {
  const results = [];
  for (const provider of input.provider ? [input.provider] : providers) {
    const params = new URLSearchParams({
      provider,
      includeMarkets: 'true',
      start: String(input.start ?? 0),
      end: String(input.end ?? 10),
    });
    for (const key of ['category', 'filter', 'query'] as const)
      if (input[key]) params.set(key, input[key]!);
    const result = z
      .object({ data: z.array(eventSchema), pagination: z.unknown().optional() })
      .parse(await request(`/events${input.query ? '/search' : ''}?${params}`, country));
    results.push({ provider, ...result });
  }
  return {
    data: results.flatMap((r) => r.data),
    pages: results.map(({ provider, pagination }) => ({ provider, pagination })),
  };
}
export async function event(id: string, country?: string) {
  return eventSchema.parse(
    await request(`/events/${encodeURIComponent(id)}?includeMarkets=true`, country),
  );
}
export async function market(id: string, country?: string) {
  return marketSchema.parse(await request(`/markets/${encodeURIComponent(id)}`, country));
}
export async function markets(input: Discovery & { event?: string }, country?: string) {
  const data = input.event
    ? [await event(input.event, country)]
    : (await events(input, country)).data;
  return data.flatMap((e) => e.markets ?? []);
}
export async function prices(id: string, country?: string) {
  const m = await market(id, country);
  const cents = (n: number | null | undefined) => (n == null ? null : n / 10_000);
  return {
    market: id,
    provider: m.provider,
    yes: {
      buyCents: cents(m.pricing?.buyYesPriceUsd),
      sellCents: cents(m.pricing?.sellYesPriceUsd),
    },
    no: { buyCents: cents(m.pricing?.buyNoPriceUsd), sellCents: cents(m.pricing?.sellNoPriceUsd) },
    forecast:
      m.provider === 'bisonfi'
        ? 'The market ID selects UP/DOWN; only YES buys are supported for each outcome market.'
        : null,
    observedAt: new Date().toISOString(),
  };
}
export async function positions(owner: string, country?: string, page = { start: 0, end: 100 }) {
  walletKey(owner, 'PREDICT_TEST_OWNER');
  if (
    !Number.isInteger(page.start) ||
    !Number.isInteger(page.end) ||
    page.start < 0 ||
    page.end <= page.start ||
    page.end - page.start > 100
  )
    throw new PredictionError('Position page must contain 1–100 entries');
  // Preserve provider pagination rather than pretending this page is the entire portfolio.
  return z
    .object({ data: z.array(positionSchema), pagination: z.unknown().optional() })
    .passthrough()
    .parse(
      await request(
        `/positions?ownerPubkey=${encodeURIComponent(owner)}&start=${page.start}&end=${page.end}`,
        country,
      ),
    );
}
async function ownedPosition(position: string | undefined, owner: string, country?: string) {
  if (!position) throw new PredictionError('Sell/claim requires a position public key');
  address(position);
  const p = positionSchema.parse(await request(`/positions/${position}`, country));
  if (p.ownerPubkey !== owner) throw new PredictionError('Position does not belong to owner', 403);
  return p;
}
async function quotedBuild(input: TradeInput, country?: string) {
  const owner = walletKey(input.owner, 'PREDICT_TEST_OWNER'),
    raw = rawAmount(input.amount);
  if (input.action === 'buy' && (raw < 5_000_000n || raw > 250_000_000n))
    throw new PredictionError('Jupiter buy size must be 5–250 USDC');
  const status = z
    .object({ trading_active: z.boolean() })
    .parse(await request('/trading-status', country));
  if (!status.trading_active)
    throw new PredictionError('Jupiter Prediction trading is paused', 409);
  const m = await market(input.market, country);
  if (m.status !== 'open' || m.tradable === false)
    throw new PredictionError('Market is not tradable', 409);
  if (m.provider === 'bisonfi' && input.side !== 'yes')
    throw new PredictionError('Forecast uses YES only; select the UP or DOWN market ID');
  if (input.action === 'sell') {
    const p = await ownedPosition(input.position, owner, country);
    if (
      p.marketId !== input.market ||
      p.isYes !== (input.side === 'yes') ||
      raw > BigInt(p.contractsMicro)
    )
      throw new PredictionError('Sell market, side or amount does not match the owned position');
  }
  const body = {
    ownerPubkey: owner,
    marketId: input.market,
    isYes: input.side === 'yes',
    isBuy: input.action === 'buy',
    ...(input.action === 'buy'
      ? { depositAmount: raw.toString(), depositMint: USDC.toBase58() }
      : { positionPubkey: input.position, contractsMicro: raw.toString() }),
  };
  const build = buildSchema.parse(await request('/orders', country, 'POST', body));
  // API exposes price protections in the build, not a documented caller-set
  // slippage parameter. Refuse protections wider than the caller's tolerance.
  const tolerance = input.slippageBps ?? 100;
  if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 1000)
    throw new PredictionError('slippageBps must be 0–1000');
  const spot =
    input.action === 'buy'
      ? input.side === 'yes'
        ? m.pricing?.buyYesPriceUsd
        : m.pricing?.buyNoPriceUsd
      : input.side === 'yes'
        ? m.pricing?.sellYesPriceUsd
        : m.pricing?.sellNoPriceUsd;
  const protection =
    input.action === 'buy' ? build.order?.maxBuyPriceUsd : build.order?.minSellPriceUsd;
  if (
    m.provider !== 'bisonfi' &&
    (!spot ||
      !protection ||
      (input.action === 'buy'
        ? BigInt(protection) * 10000n > BigInt(spot) * BigInt(10000 + tolerance)
        : BigInt(protection) * 10000n < BigInt(spot) * BigInt(10000 - tolerance)))
  )
    throw new PredictionError(
      'Provider price protection exceeds requested slippage or is unavailable',
      409,
    );
  if (
    m.provider === 'bisonfi' &&
    (build.order?.maxSlippageBps == null || build.order.maxSlippageBps > tolerance)
  )
    throw new PredictionError(
      'Forecast slippage protection exceeds requested tolerance or is unavailable',
      409,
    );
  return {
    venue: 'jupiter',
    cluster: 'mainnet-beta',
    provider: m.provider,
    market: input.market,
    side: input.side,
    action: input.action,
    amountInRaw: raw.toString(),
    inputUnit: input.action === 'buy' ? 'micro-USDC' : 'micro-contracts',
    order: build.order,
    platformFee: platformFee(),
    build,
    observedAt: new Date().toISOString(),
    basis:
      'Live provider order build; keeper fills are asynchronous. No fill is guaranteed or recorded.',
  };
}
export async function quote(input: TradeInput, country?: string) {
  const { build, ...result } = await quotedBuild(input, country);
  // A quote is not a simulated/signable transaction. Only buildTrade exposes
  // bytes, after the common pipeline verifies the final unsigned message.
  return { ...result, executionModel: build.executionModel, settlement: build.settlement };
}
export async function buildTrade(input: TradeInput, country?: string) {
  const q = await quotedBuild(input, country);
  if (!q.build.transaction)
    throw new PredictionError('Jupiter did not return an unsigned transaction', 409);
  // Managed/co-signed transactions cannot be rewritten by the shared pipeline.
  // assertUnsigned rejects them; never strip signatures or forge an execution context.
  const tx = VersionedTransaction.deserialize(Buffer.from(q.build.transaction, 'base64'));
  const prepared = await prepare(tx, input.owner!, 'PREDICT_RPC');
  const { build, ...quoteData } = q;
  return {
    ...prepared,
    quote: quoteData,
    providerOrder: build.order,
    executionModel: build.executionModel,
    settlement: build.settlement,
    submission:
      'user-signed bytes through the shared RPC sender; managed execution.context is not reusable after preparation',
  };
}
export async function buildClaim(input: { owner: string; position: string }, country?: string) {
  const owner = walletKey(input.owner, 'PREDICT_TEST_OWNER');
  const p = await ownedPosition(input.position, owner, country);
  const m = await market(p.marketId, country);
  if (m.provider === 'bisonfi')
    return { requiresClaim: false, settlement: 'auto', platformFee: platformFee() };
  if (!p.claimable || p.claimed) throw new PredictionError('Position is not claimable', 409);
  const build = buildSchema.parse(
    await request(`/positions/${input.position}/claim`, country, 'POST', { ownerPubkey: owner }),
  );
  if (!build.transaction) throw new PredictionError('Jupiter returned no claim transaction', 409);
  return {
    ...(await prepare(
      VersionedTransaction.deserialize(Buffer.from(build.transaction, 'base64')),
      owner,
      'PREDICT_RPC',
    )),
    requiresClaim: true,
    claimFeeRaw: '0',
  };
}
