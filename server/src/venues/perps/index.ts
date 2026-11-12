import * as phoenix from './phoenix.js';
import * as jupiter from './jupiter.js';
import * as pacifica from './pacifica.js';
import * as adrena from './adrena.js';
import * as velocity from './velocity.js';
import * as bullet from './bullet.js';
import * as bulk from './bulk.js';
import type { OpenInput } from './shared.js';

export const venueIds = [
  'phoenix',
  'jupperps',
  'pacifica',
  'adrena',
  'velocity',
  'bullet',
  'bulk',
] as const;
export const venues = { phoenix, jupperps: jupiter, pacifica, adrena, velocity, bullet, bulk };
export type VenueId = keyof typeof venues;
export function venueOf(id: string) {
  if (!Object.hasOwn(venues, id)) throw new Error('unknown perps venue');
  return venues[id as VenueId];
}

/** Discovery is dynamic and partial: one venue outage never hides the other markets. */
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
    { row: { market: string; markPrice: number | null; maxLeverage: number }; venues: string[] }
  >();
  for (const { venue, markets } of results)
    for (const row of markets) {
      const hit = grouped.get(row.market);
      if (hit) hit.venues.push(venue);
      else grouped.set(row.market, { row, venues: [venue] });
    }
  return {
    rows: [...grouped.values()],
    errors: results.filter((r) => r.error).map((r) => ({ venue: r.venue, error: r.error })),
    cluster: 'mainnet-beta',
  };
}

/** Entry cost per base unit. Borrow/funding and incomparable liquidity measures remain explicit. */
export async function compare(input: OpenInput) {
  const alternatives = await Promise.all(
    Object.entries(venues).map(async ([venue, adapter]) => {
      try {
        const quote = await adapter.perpQuote(input);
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
          quote,
          effectiveEntry:
            quote.entryPrice + ((input.side === 'long' ? 1 : -1) * quote.fee) / quote.baseUnits,
        };
      } catch {
        return {
          venue,
          ok: false as const,
          quote: null,
          effectiveEntry: null,
          error:
            'Live venue quote unavailable for this market/size; query the venue directly for details',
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
    alternatives,
    basis:
      'Entry price including public base opening fees per base unit; executable depth/reserve checks must pass. Unpriced collateral conversions are excluded. Ongoing borrow/funding, exit fees, rent, network costs and wallet discounts excluded. Venue funding/onboarding is checked before signing.',
    cluster: 'mainnet-beta',
  };
}
