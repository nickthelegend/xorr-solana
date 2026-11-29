import { describe, expect, it } from 'vitest';
import { orderFor, reviewKey, usableReview, amountUnit, typedAmount, type Asset } from './model';
const asset: Asset = {
  kind: 'perps',
  venue: 'phoenix',
  market: 'SOL',
  name: 'SOL',
  traderPdaIndex: 1,
  subaccountIndex: 2,
};
describe('shared order review safety', () => {
  it('marks a devnet XORR Market order as devnet and never lets another devnet asset become an order', () => {
    const devnet: Asset = { kind: 'predict', venue: 'pmamm', market: 'market', name: 'XORR', cluster: 'devnet' };
    expect(orderFor(devnet, 'yes', '25', 100, 2, 100)).toEqual({
      kind: 'predict',
      market: 'market',
      action: 'yes',
      amount: '25',
      slippageBps: 100,
      venue: 'pmamm',
      cluster: 'devnet',
    });
    expect(orderFor(devnet, 'claim', '1', 100, 2, 100)).toMatchObject({ action: 'claim', cluster: 'devnet' });
    expect(amountUnit(devnet, 'yes')).toBe('test mUSDC');
    for (const asset of [
      { ...devnet, venue: 'jupiter' },
      { ...devnet, venue: 'triad' },
      { ...devnet, kind: 'perps' as const, venue: 'phoenix' },
    ])
      expect(() => orderFor(asset, 'yes', '25', 100, 2, 100)).toThrow('XORR Markets only');
    const mainnet = orderFor({ ...devnet, cluster: 'mainnet-beta' }, 'yes', '25', 100, 2, 100);
    expect(mainnet).not.toHaveProperty('cluster');
    expect(amountUnit({ ...devnet, cluster: undefined }, 'yes')).toBe('USDC');
  });
  it('binds every reviewed input and the wallet to the prepared bytes', () => {
    const order = orderFor(asset, 'long', '25', 100, 2, 100);
    const key = reviewKey(order, 'owner'),
      prepared = { key, at: 100 };
    expect(usableReview(prepared, key, 101)).toBe(true);
    for (const patch of [
      { amount: '50' },
      { action: 'short' },
      { venue: 'jupperps' },
      { market: 'BTC' },
      { slippageBps: 200 },
      { leverage: 3 },
      { subaccountIndex: 3 },
      { takeProfit: 200 },
    ])
      expect(
        usableReview(prepared, reviewKey({ ...order, ...patch } as typeof order, 'owner'), 101),
      ).toBe(false);
    expect(usableReview(prepared, reviewKey(order, 'other-wallet'), 101)).toBe(false);
  });
  it('expires reviews and refuses missing reviews or a backwards clock', () => {
    expect(usableReview({ key: 'a', at: 100 }, 'a', 30_099)).toBe(true);
    expect(usableReview({ key: 'a', at: 100 }, 'a', 30_100)).toBe(false);
    expect(usableReview({ key: 'a', at: 100 }, 'a', 99)).toBe(false);
    expect(usableReview(undefined, 'a', 101)).toBe(false);
  });
  it('preserves Phoenix account indices for close and TP/SL', () => {
    expect(orderFor(asset, 'close', '1', 100, 2, 100)).toMatchObject({
      traderPdaIndex: 1,
      subaccountIndex: 2,
    });
    expect(orderFor(asset, 'tpsl', '1', 100, 2, 100, 200, 50)).toMatchObject({
      takeProfit: 200,
      stopLoss: 50,
      subaccountIndex: 2,
    });
  });
  it('sends integer percentage sells without leaking perps-only inputs', () => {
    const meme: Asset = { kind: 'memes', market: 'mint', name: 'Token', venue: 'jupiter' };
    expect(orderFor(meme, 'sell', '1', 100, 20, 25)).toEqual({
      kind: 'memes',
      market: 'mint',
      action: 'sell',
      amount: '1',
      slippageBps: 100,
      percent: 25,
    });
    expect(amountUnit(meme, 'buy')).toBe('SOL');
    expect(amountUnit({ ...meme, kind: 'stocks', market: 'NVDAx' }, 'sell')).toBe('NVDAx shares');
  });
});

describe('typedAmount, the docked ticket field', () => {
  it('keeps digits and one point, capped at the decimals', () => {
    expect(typedAmount('25', 2)).toBe('25');
    expect(typedAmount('1,000.555', 2)).toBe('1000.55');
    expect(typedAmount('0.1.2', 9)).toBe('0.12');
    expect(typedAmount('abc', 2)).toBe('');
  });
  it('drops leading zeros but keeps a lone zero before the point', () => {
    expect(typedAmount('007', 2)).toBe('7');
    expect(typedAmount('.5', 2)).toBe('0.5');
    expect(typedAmount('0', 2)).toBe('0');
  });
});
