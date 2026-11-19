import * as phoenix from './phoenix.js';
import * as jupiter from './jupiter.js';
import * as pacifica from './pacifica.js';
import * as adrena from './adrena.js';
import * as velocity from './velocity.js';
import * as bullet from './bullet.js';
import * as bulk from './bulk.js';
import * as gmtrade from './gmtrade.js';
import { onboarding, type Onboarding } from './onboarding.js';
import { perpMarkets } from '../../market/hyperliquid.js';
import { xStockCatalog } from '../xstocks-catalog.js';
import type { OpenInput } from './shared.js';

export const venueIds = [
  'phoenix',
  'jupperps',
  'pacifica',
  'adrena',
  'velocity',
  'bullet',
  'bulk',
  'gmtrade',
] as const;
export const venues = {
  phoenix,
  jupperps: jupiter,
  pacifica,
  adrena,
  velocity,
  bullet,
  bulk,
  gmtrade,
};
/** How each venue's orders reach the chain or the venue. */
export const transports: Record<VenueId, 'wallet' | 'venue-cosigned' | 'message' | 'keeper-order'> =
  {
    phoenix: 'wallet',
    jupperps: 'venue-cosigned',
    pacifica: 'message',
    adrena: 'wallet',
    velocity: 'wallet',
    bullet: 'message',
    bulk: 'message',
    gmtrade: 'keeper-order',
  };
export type VenueId = keyof typeof venues;
export function venueOf(id: string) {
  if (!Object.hasOwn(venues, id)) throw new Error('unknown perps venue');
  return venues[id as VenueId];
}

/** Discovery is dynamic and partial: one venue outage never hides the other markets. */
/**
 * The underlying's 24h move for each listed market (2026-11-19). None of the Solana venues reports one, so the phone's
 * Perps list read "—" on every row. Crypto and metals come from Hyperliquid's public day reference (the move of the
 * asset, mark against its price a day ago); equities from the xStocks feed for the same share. A market neither
 * source knows stays null and the row keeps its "—".
 */
async function dayMoves(markets: readonly { market: string; assetClass?: string }[]) {
  const [hl, xs] = await Promise.all([
    perpMarkets().catch(() => [] as Awaited<ReturnType<typeof perpMarkets>>),
    xStockCatalog().catch(() => [] as Awaited<ReturnType<typeof xStockCatalog>>),
  ]);
  const crypto = new Map(hl.map((m) => [m.symbol.toUpperCase(), m.change24hPct]));
  const shares = new Map(xs.map((r) => [r.symbol.replace(/x$/, '').toUpperCase(), r.change24hPct]));
  const out = new Map<string, number>();
  for (const { market, assetClass } of markets) {
    const base = market.replace(/[-/].*$/, '').toUpperCase();
    const move = assetClass === 'equities' ? shares.get(base) : (crypto.get(base) ?? shares.get(base));
    if (move != null && Number.isFinite(move)) out.set(market, Math.round(move * 100) / 100);
  }
  return out;
}

export async function allMarkets() {
  const results = await Promise.all(
    Object.entries(venues).map(async ([venue, adapter]) => {
      try {
        return { venue, markets: await adapter.perpMarkets(), error: null };
      } catch {
        return { venue, markets: [], error: 'Live venue discovery unavailable; retry this venue' };
      }
    }),
  );
  const grouped = new Map<
    string,
    {
      row: { market: string; markPrice: number | null; maxLeverage: number; assetClass?: string };
      venues: string[];
      change24hPct?: number | null;
    }
  >();
  for (const { venue, markets } of results)
    for (const row of markets) {
      const hit = grouped.get(row.market);
      if (hit) {
        hit.venues.push(venue);
        // The first venue to list a market may not price it (BONK read "—" with two venues listing it).
        if (hit.row.markPrice == null && row.markPrice != null) hit.row = { ...row };
      } else grouped.set(row.market, { row, venues: [venue] });
    }
  const moves = await dayMoves([...grouped.values()].map((g) => g.row));
  for (const g of grouped.values()) g.change24hPct = moves.get(g.row.market) ?? null;
  return {
    rows: [...grouped.values()],
    errors: results.filter((r) => r.error).map((r) => ({ venue: r.venue, error: r.error })),
    cluster: 'mainnet-beta',
  };
}

/**
 * How long a comparison waits for any one venue's quote (2026-11-19). The comparison waited for all eight, so it took as
 * long as the slowest: `/perps/quote` p95 was 1.2–9 s under the 100-user load test (docs/v2/LOAD-TEST-2026-11-19.md)
 * while its p50 was 0.4 s. A venue that misses the deadline is listed as not compared; its call is not cancelled.
 */
export const QUOTE_DEADLINE_MS = Number(process.env.PERPS_QUOTE_DEADLINE_MS ?? 4_000);
class QuoteLate extends Error {}
/** The venue's own promise type comes back unchanged (each adapter's quote has its own shape). */
function withinDeadline<P extends Promise<unknown>>(quote: P): P {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new QuoteLate()), QUOTE_DEADLINE_MS);
    timer.unref?.();
  });
  quote.catch(() => undefined);
  return Promise.race([quote, late]).finally(() => clearTimeout(timer)) as P;
}

/**
 * Entry cost per base unit. Borrow/funding and incomparable liquidity measures remain explicit.
 * With an owner, every alternative also carries that wallet's live onboarding state, and
 * `bestReady` is the best venue the wallet can open on right now.
 */
export async function compare(input: OpenInput) {
  const owner = input.owner;
  const readiness = owner
    ? Object.fromEntries(
        await Promise.all(
          venueIds.map(async (venue) => {
            try {
              return [venue, await onboarding(venue, owner, { ...input, usd: input.usd })] as const;
            } catch {
              return [venue, null] as const;
            }
          }),
        ),
      )
    : null;
  const alternatives = await Promise.all(
    Object.entries(venues).map(async ([venue, adapter]) => {
      try {
        const quote = await withinDeadline(adapter.perpQuote(input));
        if (
          ('comparable' in quote && !quote.comparable) ||
          !Number.isFinite(quote.entryPrice) ||
          !Number.isFinite(quote.fee) ||
          !Number.isFinite(quote.baseUnits) ||
          quote.baseUnits <= 0
        )
          throw new Error('Unpriced collateral conversion or invalid quote');
        return {
          venue,
          ok: true as const,
          transport: transports[venue as VenueId],
          onboarding: readiness ? (readiness[venue] as Onboarding | null) : undefined,
          quote,
          effectiveEntry:
            quote.entryPrice + ((input.side === 'long' ? 1 : -1) * quote.fee) / quote.baseUnits,
        };
      } catch (e) {
        return {
          venue,
          ok: false as const,
          transport: transports[venue as VenueId],
          onboarding: readiness ? (readiness[venue] as Onboarding | null) : undefined,
          quote: null,
          effectiveEntry: null,
          error:
            e instanceof QuoteLate
              ? `No live quote within ${QUOTE_DEADLINE_MS / 1000} s; not compared`
              : 'Live venue quote unavailable for this market/size; query the venue directly for details',
        };
      }
    }),
  );
  const ranked = alternatives
    .filter((a) => a.ok)
    .sort((a, b) =>
      input.side === 'long'
        ? a.effectiveEntry! - b.effectiveEntry!
        : b.effectiveEntry! - a.effectiveEntry!,
    );
  return {
    best: ranked[0] ?? null,
    bestReady: readiness ? (ranked.find((a) => a.onboarding?.canOpen) ?? null) : undefined,
    alternatives,
    basis:
      'Entry price including public base opening fees per base unit; executable depth/reserve checks must pass. Unpriced collateral conversions are excluded. Ongoing borrow/funding, exit fees, rent, network costs and wallet discounts excluded. Venue funding/onboarding is checked before signing.',
    cluster: 'mainnet-beta',
  };
}
