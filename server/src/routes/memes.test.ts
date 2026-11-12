import { expect, it } from 'vitest';
import { memesRoutes } from './memes.js';
it('publishes the editable quick-buy and sell presets', async () => {
  expect(await (await memesRoutes.request('/memes/presets')).json()).toMatchObject({
    buySol: ['0.1', '0.5', '1'],
    sellPercent: [25, 50, 100],
  });
});
it('rejects malformed mint, chain, paging and feed selectors before upstream reads', async () => {
  for (const path of [
    '/memes/tokens/not-a-mint',
    '/memes/feed?kind=eth',
    '/memes/feed?page=0',
    '/memes/feed?page=11',
  ])
    expect((await memesRoutes.request(path)).status).toBe(400);
});
it('refuses owner injection and invalid trade shapes before resolving a wallet', async () => {
  const mint = 'So11111111111111111111111111111111111111112';
  for (const body of [
    { mint, action: 'buy', sol: '0.1', owner: mint },
    { mint, action: 'sell', percent: 75 },
    { mint, action: 'buy', sol: '1e3' },
    { mint, action: 'buy', sol: '0' },
    { mint, action: 'buy', sol: '18446744073709551616' },
    { mint, action: 'buy', sol: '1', slippageBps: 1001 },
    { mint, action: 'sell', percent: 25, sol: '1' },
  ]) {
    expect(
      (
        await memesRoutes.request('/memes/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).status,
    ).toBe(400);
  }
});
it('rejects invalid signed payload and invalid JSON without printing upstream errors', async () => {
  const r = await memesRoutes.request('/memes/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  expect(r.status).toBe(400);
  expect((await memesRoutes.request('/memes/prepare', { method: 'POST', body: '{' })).status).toBe(
    400,
  );
});
