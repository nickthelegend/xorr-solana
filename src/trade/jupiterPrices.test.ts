import { describe, expect, it } from 'vitest';
import { jupiterCents, jupiterEventRows, jupiterMarketSnapshot, type JupiterEvent } from './jupiterPrices';

/*
 * Shaped like the server's `/predict/jupiter/events` and `/predict/jupiter/markets/:id` answers, which pass Jupiter's
 * `pricing` through untouched (server/src/venues/predict/jupiter.ts, `marketSchema`). Jupiter quotes those prices in
 * micro-USD: "850000 is $0.85" (developers.jup.ag/docs/prediction, quick start: buyYesPriceUsd 850000, buyNoPriceUsd
 * 151000). The server's own `prices()` already reads them that way (n / 10_000 = cents).
 */
const events: JupiterEvent[] = [
  {
    eventId: 'evt-1',
    title: 'Fed decision in December?',
    markets: [
      { marketId: 'm-cut', title: 'Cut 25 bps', tradable: true, pricing: { buyYesPriceUsd: 650_000, buyNoPriceUsd: 360_000 } },
      { marketId: 'm-docs', title: 'Docs example', tradable: true, pricing: { buyYesPriceUsd: 850_000, buyNoPriceUsd: 151_000 } },
      { marketId: 'm-none', title: 'No quote yet', tradable: false, pricing: { buyYesPriceUsd: null } },
    ],
  },
];

describe('Jupiter prediction prices are micro-USD', () => {
  it('shows a 0.65 USD Yes as 65¢', () => {
    const [cut, docs, none] = jupiterEventRows(events);
    expect(cut).toMatchObject({ market: 'm-cut', yes: 65, no: 36, tradable: true, meta: 'Fed decision in December?' });
    expect(docs).toMatchObject({ yes: 85, no: 15.1 });
    expect(none).toMatchObject({ yes: null, no: null, tradable: false });
  });

  it('gives the market page cents for the odds and USD for the price', () => {
    const snap = jupiterMarketSnapshot(
      { marketId: 'm-cut', title: 'Cut 25 bps', status: 'open', tradable: true, pricing: { buyYesPriceUsd: 650_000, buyNoPriceUsd: 360_000 } },
      'predict',
      'm-cut',
      'jupiter',
    );
    expect(snap).toMatchObject({ price: 0.65, yes: 65, no: 36, stat: 'open', tradable: true });
  });

  it('keeps the ends of the range and refuses anything a $1 contract cannot cost', () => {
    expect(jupiterCents(0)).toBe(0);
    expect(jupiterCents(1_000_000)).toBe(100);
    expect(jupiterCents(65_000_000)).toBeNull();
    expect(jupiterCents(-1)).toBeNull();
    expect(jupiterCents(Number.NaN)).toBeNull();
    expect(jupiterCents(undefined)).toBeNull();
  });
});
