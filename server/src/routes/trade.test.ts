import { describe, it, expect } from 'vitest';
import { orderInput, tradeRoutes } from './trade.js';
const stock = { kind: 'stocks', market: 'NVDAx', action: 'buy', amount: '10', slippageBps: 50 };
describe('shared wallet trade entry', () => {
  it('refuses owner injection and unreviewed fields', () => {
    expect(orderInput.safeParse({ ...stock, owner: 'another-wallet' }).success).toBe(false);
    expect(orderInput.safeParse({ ...stock, chain: 'other-chain' }).success).toBe(false);
  });
  it('rejects zero, negative, exponent and non-finite amounts', () => {
    for (const amount of ['0', '-1', '1e4', 'Infinity', 'NaN', '0.0000000001'])
      expect(orderInput.safeParse({ ...stock, amount }).success).toBe(false);
  });
  it('bounds reviewed slippage and leverage', () => {
    for (const slippageBps of [-1, 1001, 0.5])
      expect(orderInput.safeParse({ ...stock, slippageBps }).success).toBe(false);
    for (const leverage of [0, 1001, Infinity])
      expect(
        orderInput.safeParse({
          ...stock,
          kind: 'perps',
          venue: 'phoenix',
          action: 'long',
          leverage,
        }).success,
      ).toBe(false);
  });
  it('only accepts supported venues and percentage sells', () => {
    expect(
      orderInput.safeParse({
        ...stock,
        kind: 'perps',
        venue: 'unknown',
        action: 'long',
        leverage: 2,
      }).success,
    ).toBe(false);
    expect(
      orderInput.safeParse({ ...stock, kind: 'memes', action: 'sell', percent: 99 }).success,
    ).toBe(false);
    expect(
      orderInput.parse({ ...stock, kind: 'memes', action: 'sell', percent: 25 }),
    ).toMatchObject({ percent: 25 });
  });
  it('requires an explicit percentage sell and a separate TP/SL review', () => {
    expect(orderInput.safeParse({ ...stock, kind: 'memes', action: 'sell' }).success).toBe(false);
    expect(
      orderInput.safeParse({
        ...stock,
        kind: 'perps',
        venue: 'phoenix',
        action: 'tpsl',
        leverage: 2,
      }).success,
    ).toBe(false);
    expect(
      orderInput.safeParse({
        ...stock,
        kind: 'perps',
        venue: 'phoenix',
        action: 'long',
        leverage: 2,
        stopLoss: 1,
      }).success,
    ).toBe(false);
  });
  it('enforces Jupiter prediction size and USDC precision before a venue call', () => {
    for (const amount of ['4.99', '250.01', '5.0000001'])
      expect(
        orderInput.safeParse({
          kind: 'predict',
          venue: 'jupiter',
          market: 'event',
          action: 'yes',
          slippageBps: 100,
          amount,
        }).success,
      ).toBe(false);
    expect(orderInput.safeParse({ ...stock, amount: '0.0000001' }).success).toBe(false);
  });
  it('retains bounded Phoenix account indices on position actions', () => {
    const input = {
      ...stock,
      kind: 'perps',
      venue: 'phoenix',
      action: 'close',
      leverage: 2,
      traderPdaIndex: 0,
      subaccountIndex: 2,
    };
    expect(orderInput.parse(input)).toMatchObject({ traderPdaIndex: 0, subaccountIndex: 2 });
    expect(orderInput.safeParse({ ...input, subaccountIndex: 256 }).success).toBe(false);
  });
  it('rejects malformed prepare before invoking a wallet or venue', async () => {
    const res = await tradeRoutes.request('/trade/prepare', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...stock, owner: 'injected' }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid trade request' });
  });
  it('requires an opaque registered handle and valid signed bytes for send', async () => {
    const res = await tradeRoutes.request('/trade/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tradeId: 'unregistered', transaction: 'not base64' }),
    });
    expect(res.status).toBe(400);
  });
});
