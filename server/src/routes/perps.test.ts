import { describe, expect, it } from 'vitest';
import { perpsRoutes } from './perps.js';
const request = (path: string, body: unknown) =>
  perpsRoutes.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
describe('perps HTTP request boundaries without external mocks', () => {
  it('publishes only the implemented Solana venues', async () => {
    const r = await perpsRoutes.request('/perps/venues');
    expect(r.status).toBe(200);
    const j = (await r.json()) as { chain: string; venues: { id: string }[] };
    expect(j.chain).toBe('solana');
    expect(j.venues.map((v: { id: string }) => v.id)).toEqual([
      'phoenix',
      'jupperps',
      'pacifica',
      'adrena',
      'velocity',
      'bullet',
      'bulk',
      'gmtrade',
    ]);
  });
  it('rejects unknown venues without calling an upstream', async () => {
    const r = await perpsRoutes.request('/perps/unknown/markets');
    expect(r.status).toBe(400);
  });
  it('rejects malformed quotes and dangerous trade inputs before builds', async () => {
    expect(
      (await perpsRoutes.request('/perps/phoenix/quote?market=SOL&side=long&usd=-10&leverage=2'))
        .status,
    ).toBe(400);
    for (const operation of ['open', 'close', 'tpsl'])
      expect((await request(`/perps/phoenix/${operation}`, {})).status).toBe(400);
    expect(
      (
        await request('/perps/jupperps/open', {
          owner: '4ACfpUFoaSD9bfPdeu6DBt89gB6ENTeHBXCAi87NhDEE',
          market: 'SOL',
          side: 'long',
          usd: 10,
          leverage: 2,
          slippageBps: 1001,
        })
      ).status,
    ).toBe(400);
  });
});
