import { describe, expect, it } from 'vitest';
import { RulesSchema, rulesCommitment, rulesHash, summarize, warmupBars } from './rules.js';

const base = {
  version: 1,
  instrument: { kind: 'perp', market: 'sol-perp', venue: 'phoenix' },
  timeframe: '1d',
  entry: { all: [{ type: 'ma_cross', ma: 'ema', fast: 10, slow: 30, direction: 'below' }] },
  side: 'short',
  sizePct: 50,
  leverage: 2,
  exits: { stopPct: 8, takeProfitPct: 20 },
};

describe('the rules format', () => {
  it('accepts a perp short and normalises the market name', () => {
    const r = RulesSchema.parse(base);
    expect(r.instrument).toEqual({ kind: 'perp', market: 'SOL', venue: 'phoenix' });
  });

  it('defaults leverage to 1x', () => {
    const { leverage: _l, ...rest } = base;
    expect(RulesSchema.parse({ ...rest, side: 'long', instrument: { kind: 'sol' } }).leverage).toBe(1);
  });

  const refused: [string, unknown][] = [
    ['a short on spot', { ...base, instrument: { kind: 'sol' } }],
    ['leverage on an xStock', { ...base, side: 'long', instrument: { kind: 'xstock', symbol: 'NVDAx' } }],
    ['an unknown xStock', { ...base, side: 'long', leverage: 1, instrument: { kind: 'xstock', symbol: 'FAKEx' } }],
    ['a perp venue without a candle source', { ...base, instrument: { kind: 'perp', market: 'SOL', venue: 'drift' } }],
    ['funding on spot', { ...base, side: 'long', leverage: 1, instrument: { kind: 'sol' }, entry: { all: [{ type: 'funding', op: 'positive' }] } }],
    ['a funding threshold with no rate', { ...base, entry: { all: [{ type: 'funding', op: 'above' }] } }],
    ['a fast average that is not faster', { ...base, entry: { all: [{ type: 'ma_cross', ma: 'sma', fast: 30, slow: 30, direction: 'above' }] } }],
    ['no exits', { ...base, exits: {} }],
    ['a stop past liquidation', { ...base, leverage: 10, exits: { stopPct: 12 } }],
    ['an unknown field', { ...base, note: 'buy the dip' }],
    ['six conditions', { ...base, entry: { all: Array(6).fill({ type: 'rsi', period: 14, op: 'below', value: 30 }) } }],
    ['a size over the budget', { ...base, sizePct: 150 }],
  ];
  for (const [name, input] of refused) {
    it(`refuses ${name}`, () => expect(RulesSchema.safeParse(input).success).toBe(false));
  }

  it('summarises the rules from the rules, in one line', () => {
    const r = RulesSchema.parse({ ...base, entry: { all: [...base.entry.all, { type: 'funding', op: 'positive' }] } });
    expect(summarize(r)).toBe(
      'Short SOL-PERP on the 1d chart at 2x with 50% of the budget when the 10-bar EMA crosses below the 30-bar EMA and funding is positive (longs pay); take profit at 20%, stop at 8%.',
    );
  });

  it('hashes the data, not the key order', () => {
    const a = RulesSchema.parse(base);
    const b = RulesSchema.parse({ exits: { takeProfitPct: 20, stopPct: 8 }, leverage: 2, sizePct: 50, side: 'short', entry: base.entry, timeframe: '1d', instrument: base.instrument, version: 1 });
    expect(rulesHash(a)).toBe(rulesHash(b));
    expect(rulesHash(a)).not.toBe(rulesHash({ ...a, sizePct: 51 }));
  });

  it('commits to the rules through a salt, so the commitment says nothing without it', () => {
    const r = RulesSchema.parse(base);
    expect(rulesCommitment(r, 'a')).not.toBe(rulesCommitment(r, 'b'));
    expect(rulesCommitment(r, 'a')).not.toBe(rulesHash(r));
    expect(rulesCommitment(r, 'a')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('knows how much warm-up its indicators need', () => {
    expect(warmupBars(RulesSchema.parse(base))).toBe(91);
  });
});
