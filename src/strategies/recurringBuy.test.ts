import { describe, expect, it } from 'vitest';
import { recurringSentence, recurringSymbol } from './recurringBuyText';

describe('recurring buy symbol', () => {
  it('keeps the pick while it is offered, else the first offered', () => {
    expect(recurringSymbol('TSLAx', ['NVDAx', 'TSLAx'])).toBe('TSLAx');
    expect(recurringSymbol('GONEx', ['NVDAx', 'TSLAx'])).toBe('NVDAx');
    expect(recurringSymbol(undefined, ['WETH', 'CBBTC'])).toBe('WETH');
  });

  it('is none, never an empty name, when nothing is offered (a local chain offers USDC alone)', () => {
    expect(recurringSymbol(undefined, [])).toBeNull();
    expect(recurringSymbol('NVDAx', [])).toBeNull();
  });
});

describe('recurring buy sentence', () => {
  it('names what it buys', () => {
    expect(recurringSentence(50, 'NVDAx', 'weekly')).toBe('$50 of NVDAx, weekly');
  });

  it('never reads "of ," without a symbol', () => {
    expect(recurringSentence(50, null, 'weekly')).toBe('$50, weekly');
  });
});
