import { describe, expect, it } from 'vitest';
import { daysLive, endedReason, explorerTx, plainPct, priceLabel, priceSplit, ratio, returnPct, ruleChips, shortHash, signalLine, typedPositive, windowLabel } from './format';
import type { Rules } from './api';

const RULES: Rules = {
  version: 1,
  instrument: { kind: 'perp', market: 'SOL', venue: 'phoenix' },
  timeframe: '1d',
  entry: { all: [{ type: 'ma_cross', ma: 'ema', fast: 10, slow: 30, direction: 'below' }, { type: 'funding', op: 'positive' }] },
  side: 'short',
  sizePct: 40,
  leverage: 2,
  exits: { stopPct: 8, timeStopBars: 20 },
};

describe('strategy market words', () => {
  it('splits the rules into chips a reader can check one by one', () => {
    expect(ruleChips(RULES).map((c) => c.text)).toEqual([
      'SOL-PERP on Phoenix, 1d bars',
      '10-bar EMA crosses below the 30-bar',
      'Funding positive (longs pay)',
      'Short 40% of budget at 2x',
      'Stop 8%',
      'Exit after 20 bars',
    ]);
  });

  it('prices a listing in words', () => {
    expect(priceLabel({ kind: 'monthly', usdc: 12 })).toBe('$12.00 a month');
    expect(priceLabel({ kind: 'monthly', usdc: 0 })).toBe('Free');
    expect(priceLabel({ kind: 'performance', pctOfProfit: 20 })).toBe('20% of profit');
    expect(priceLabel(null)).toBe('Not priced');
  });

  it('says a record under a day as such, never as zero days', () => {
    expect(daysLive(0)).toBe('Not started');
    expect(daysLive(0.4)).toBe('Under a day live');
    expect(daysLive(1.2)).toBe('1 day live');
    expect(daysLive(12.9)).toBe('12 days live');
  });

  it('signs returns with U+2212 and leaves drawdowns unsigned', () => {
    expect(returnPct(-9.49)).toBe('−9.5%');
    expect(returnPct(4.13)).toBe('+4.1%');
    expect(plainPct(19.12)).toBe('19.1%');
    expect(ratio(-0.0712)).toBe('−0.07');
    expect(ratio(null)).toBe('—');
  });

  it('links an anchor on the cluster it names', () => {
    expect(explorerTx('abc', 'solana-mainnet', 'x')).toBe('https://explorer.solana.com/tx/abc');
    expect(explorerTx('abc', 'solana-devnet', 'x')).toBe('https://explorer.solana.com/tx/abc?cluster=devnet');
    expect(explorerTx('abc', 'solana-localnet', 'http://127.0.0.1:8899')).toBe(
      'https://explorer.solana.com/tx/abc?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899',
    );
  });

  it('reads a signal in a line', () => {
    expect(signalLine('listed', { sealed: true })).toBe('Listed with sealed rules');
    expect(signalLine('entry', { side: 'short', price: 141.2 })).toBe('Short at $141.20');
    expect(signalLine('exit', { price: 150, netPct: -2.5 })).toBe('Closed at $150.00, −2.50% on margin');
  });

  it('shortens hashes and reads typed amounts', () => {
    expect(shortHash('9eb1837712ee680ab559fd97a1b9d321')).toBe('9eb183…d321');
    expect(typedPositive('$1,000')).toBe(1000);
    expect(typedPositive('')).toBeUndefined();
    expect(typedPositive('0')).toBeUndefined();
  });
});

describe('the price split', () => {
  it('takes the marketplace fee from a monthly price, never adds it', () => {
    expect(priceSplit({ kind: 'monthly', usdc: 10 }, 10)).toEqual({ kind: 'monthly', pays: 10, marketFee: 1, creatorGets: 9, marketFeePct: 10 });
    expect(priceSplit({ kind: 'monthly', usdc: 0 }, 10)).toMatchObject({ pays: 0, marketFee: 0, creatorGets: 0 });
  });

  it('splits a share of profit into shares of the profit', () => {
    expect(priceSplit({ kind: 'performance', pctOfProfit: 20 }, 10)).toEqual({
      kind: 'performance',
      paysPct: 20,
      marketFeePctOfProfit: 2,
      creatorGetsPct: 18,
      marketFeePct: 10,
    });
  });

  it('guesses nothing when the share or the price is unknown', () => {
    expect(priceSplit({ kind: 'monthly', usdc: 10 }, undefined)).toBeNull();
    expect(priceSplit(null, 10)).toBeNull();
  });
});

describe('words for a try and an ended copy', () => {
  it('names the window', () => {
    expect(windowLabel(30)).toBe('30 days');
    expect(windowLabel(90)).toBe('3 months');
    expect(windowLabel(180)).toBe('6 months');
    expect(windowLabel(365)).toBe('1 year');
    expect(windowLabel(730)).toBe('2 years');
  });

  it('says why a copy ended', () => {
    expect(endedReason('stop_loss')).toBe('Hit your stop');
    expect(endedReason('unsubscribed')).toBe('Stopped by you');
    expect(endedReason(null)).toBe('Ended');
  });
});
