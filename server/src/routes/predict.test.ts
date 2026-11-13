import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { predictRoutes } from './predict.js';
import { gate, verifiedCountry } from '../venues/predict/compliance.js';
import { rawAmount } from '../venues/predict/shared.js';

const saved = process.env.PREDICT_REGION_SECRET;
afterEach(() => {
  if (saved === undefined) delete process.env.PREDICT_REGION_SECRET;
  else process.env.PREDICT_REGION_SECRET = saved;
});
function region(country: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  process.env.PREDICT_REGION_SECRET = 'local-boundary-test-only';
  return new Headers({
    'x-xorr-region-country': country,
    'x-xorr-region-timestamp': timestamp,
    'x-xorr-region-signature': createHmac('sha256', 'local-boundary-test-only')
      .update(`${country}.${timestamp}`)
      .digest('hex'),
  });
}
describe('prediction boundaries, no external mocks', () => {
  it('lists the four Solana venues, pm-AMM core and source-linked notices', async () => {
    const r = await predictRoutes.request('/predict/venues');
    expect(r.status).toBe(200);
    const result = (await r.json()) as {
      chain: string;
      core: string;
      venues: { id: string; compliance: { source: string } }[];
    };
    expect(result).toMatchObject({ chain: 'solana', core: 'pmamm' });
    expect(result.venues.map((v: { id: string }) => v.id)).toEqual([
      'jupiter',
      'pmamm',
      'triad',
      'world',
    ]);
    expect(
      result.venues.every((v: { compliance: { source: string } }) =>
        v.compliance.source.startsWith('https://'),
      ),
    ).toBe(true);
  });
  it('publishes categories without inventing on-chain categories', async () => {
    const r = await predictRoutes.request('/predict/categories');
    expect(((await r.json()) as { categories: string[] }).categories).toEqual(
      expect.arrayContaining(['crypto', 'sports', 'politics', 'culture']),
    );
    expect(
      (
        (await (await predictRoutes.request('/predict/pmamm/categories')).json()) as {
          categories: string[];
        }
      ).categories,
    ).toEqual([]);
  });
  it.each(['US', 'KR'])(
    'blocks signed %s assertions before any upstream request',
    async (country) => {
      for (const path of ['events', 'markets', 'prices', 'quote', 'positions']) {
        expect(
          (await predictRoutes.request(`/predict/jupiter/${path}`, { headers: region(country) }))
            .status,
        ).toBe(451);
      }
      for (const path of ['buy', 'sell', 'claim'])
        expect(
          (
            await predictRoutes.request(`/predict/jupiter/${path}`, {
              method: 'POST',
              headers: region(country),
              body: '{}',
            })
          ).status,
        ).toBe(451);
    },
  );
  it('rejects missing, spoofed, expired and changed region assertions', () => {
    expect(verifiedCountry(new Headers({ 'cf-ipcountry': 'IN' }))).toBeUndefined();
    expect(verifiedCountry(region('IN', '1000000000'))).toBeUndefined();
    const signed = region('IN');
    expect(verifiedCountry(signed)).toBe('IN');
    signed.set('x-xorr-region-country', 'GB');
    expect(verifiedCountry(signed)).toBeUndefined();
    expect(() => gate('jupiter')).toThrow('Verified caller region');
  });
  it('keeps notices available while unknown regions fail closed', async () => {
    expect((await predictRoutes.request('/predict/jupiter/events?country=IN')).status).toBe(451);
    const r = await predictRoutes.request('/predict/jupiter/compliance');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      allowed: false,
      country: null,
      blockedCountries: expect.arrayContaining(['US', 'KR', 'UA-43', 'SG']),
    });
  });
  it('refuses World pricing, trades and claims with the documented blocker, before any RPC', async () => {
    const r = await predictRoutes.request('/predict/venues');
    const world = (
      (await r.json()) as { venues: { id: string; capabilities: object }[] }
    ).venues.find((v) => v.id === 'world');
    expect(world?.capabilities).toMatchObject({ prices: false, trade: false, claim: false });
    const owner = 'HHga7efPFvtw1U1GvUeNpLah2QeCYs1DxKQJhpdjte4h';
    const checks = [
      await predictRoutes.request(
        '/predict/world/prices?market=1KmckW7aiYqSgpnKNzrkXTR6GyXdYF1DmUurw96ncMs',
      ),
      await predictRoutes.request(
        `/predict/world/quote?market=abc&side=yes&amount=1&owner=${owner}`,
      ),
      await predictRoutes.request('/predict/world/buy', {
        method: 'POST',
        body: JSON.stringify({ market: 'abc', side: 'yes', amount: '1', owner }),
      }),
      await predictRoutes.request('/predict/world/claim', {
        method: 'POST',
        body: JSON.stringify({ owner, market: 'abc' }),
      }),
    ];
    for (const res of checks) {
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: string }).error).toMatch(/^BLOCKED: World/);
    }
  });
  it('rejects non-integer Triad market IDs before any RPC', async () => {
    expect((await predictRoutes.request('/predict/triad/prices?market=abc')).status).toBe(400);
  });
  it('does not invent pm-AMM country restrictions', () => {
    expect(() => gate('pmamm')).not.toThrow();
    expect(() => gate('pmamm', 'US')).not.toThrow();
  });
  it('enforces incorporated localities and requires Ukraine subdivision evidence', () => {
    for (const country of ['SG', 'TW', 'IR', 'UA-43', 'UA-40', 'UA'])
      expect(() => gate('jupiter', country)).toThrow();
    expect(() => gate('jupiter', 'UA-32')).not.toThrow();
    expect(() => gate('jupiter', 'IN')).not.toThrow();
  });
  it('requires the terms eligibility representation, after region verification', async () => {
    expect(
      (await predictRoutes.request('/predict/jupiter/events', { headers: region('IN') })).status,
    ).toBe(403);
  });
  it('rejects unknown venues and malformed orders without touching RPC', async () => {
    expect((await predictRoutes.request('/predict/unknown/markets')).status).toBe(400);
    for (const path of ['buy', 'sell', 'claim'])
      expect(
        (await predictRoutes.request(`/predict/pmamm/${path}`, { method: 'POST', body: '{}' }))
          .status,
      ).toBe(400);
    for (const amount of ['-1', 'NaN', '1e6', '0.0000001'])
      expect(
        (await predictRoutes.request(`/predict/pmamm/quote?market=abc&side=yes&amount=${amount}`))
          .status,
      ).toBe(400);
  });
  it('uses exact six-decimal amounts and rejects zero/unsafe inputs', () => {
    expect(rawAmount('5.000001')).toBe(5000001n);
    expect(rawAmount('250')).toBe(250000000n);
    for (const value of ['0', '-1', '1e6', '1.1234567', '999999999999', 'NaN'])
      expect(() => rawAmount(value)).toThrow();
  });
});
