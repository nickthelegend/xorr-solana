import * as phoenix from './phoenix.js';
import * as jupiter from './jupiter.js';
import type { OpenInput } from './shared.js';

export const venues = { phoenix, jupperps: jupiter };
export type VenueId = keyof typeof venues;
export function venueOf(id: string) {
  if (id !== 'phoenix' && id !== 'jupperps') throw new Error('unknown perps venue');
  return venues[id];
}

/** Entry cost per base unit. Borrow/funding and incomparable liquidity measures remain explicit. */
export async function compare(input: OpenInput) {
  const alternatives = await Promise.all(
    Object.entries(venues).map(async ([venue, adapter]) => {
      try {
        const quote = await adapter.perpQuote(input);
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
      'Entry price including venue opening fees per base unit; visible depth/JLP reserve checks must pass. Ongoing borrow/funding, swaps, rent and network costs excluded.',
    cluster: 'mainnet-beta',
  };
}
