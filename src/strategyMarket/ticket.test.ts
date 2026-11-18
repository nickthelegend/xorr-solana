import { describe, expect, it } from 'vitest';
import { ticketOrder } from './ticket';

describe('a signal ticket opens the order sheet', () => {
  it('opens a perp at the signal’s side, margin and leverage', () => {
    expect(ticketOrder({ kind: 'perps-open', venue: 'phoenix', market: 'SOL', side: 'short', usd: 80.456, leverage: 2 })).toEqual({
      asset: { kind: 'perps', market: 'SOL', name: 'SOL', venue: 'phoenix' },
      action: 'short',
      initialAmount: '80.46',
      initialLeverage: 2,
    });
  });

  it('closes the market on an exit', () => {
    expect(ticketOrder({ kind: 'perps-close', venue: 'phoenix', market: 'BTC' })).toEqual({
      asset: { kind: 'perps', market: 'BTC', name: 'BTC', venue: 'phoenix' },
      action: 'close',
    });
  });
});
