/** A limited GeckoTerminal minute serves the last real list again, marked stale, instead of an empty Memes tab. */
import { afterEach, expect, it, vi } from 'vitest';
import { feed } from './gecko.js';

const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const POOL = 'So11111111111111111111111111111111111111112';
const doc = {
  data: [
    {
      id: `solana_${POOL}`,
      attributes: { address: POOL, name: 'TEST / SOL', base_token_price_usd: '0.5' },
      relationships: { base_token: { data: { id: `solana_${MINT}` } }, dex: { data: { id: 'raydium' } } },
    },
  ],
  included: [{ id: `solana_${MINT}`, attributes: { address: MINT, name: 'Test', symbol: 'TEST' } }],
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('serves the last list with stale: true while GeckoTerminal answers 429, and gives up after fifteen minutes', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-13T00:00:00Z'));
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(doc), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const fresh = await feed('new', 7);
  expect(fresh.stale).toBe(false);
  expect(fresh.pools[0]?.symbol).toBe('TEST');

  fetch.mockResolvedValue(new Response('{}', { status: 429 }));
  vi.setSystemTime(new Date('2026-11-13T00:02:00Z'));
  const stale = await feed('new', 7);
  expect(stale.stale).toBe(true);
  expect(stale.observedAt).toBe(fresh.observedAt);

  vi.setSystemTime(new Date('2026-11-13T00:20:00Z'));
  await expect(feed('new', 7)).rejects.toThrow(/limiting requests/);
});
