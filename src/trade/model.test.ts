import { describe, expect, it } from 'vitest';
import { orderFor, reviewKey, usableReview, amountUnit, type Asset } from './model';
const asset: Asset = {
  kind: 'perps',
  venue: 'phoenix',
  market: 'SOL',
  name: 'SOL',
  traderPdaIndex: 1,
  subaccountIndex: 2,
};
describe('shared order review safety', () => {
  it('refuses a devnet preview before it can become a mainnet order', () => {
    expect(() =>
      orderFor(
        { kind: 'predict', venue: 'pmamm', market: 'market', name: 'Preview', cluster: 'devnet' },
        'yes',
        '25',
        100,
        2,
        100,
      ),
    ).toThrow('Devnet preview');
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
