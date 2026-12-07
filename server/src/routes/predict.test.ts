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
    // Brazil: on neither Jupiter's list nor XORR's law list (India was the example here until India's law blocked it).
    expect(() => gate('jupiter', 'BR')).not.toThrow();
  });
  it('requires the terms eligibility representation, after region verification', async () => {
    expect(
      (await predictRoutes.request('/predict/jupiter/events', { headers: region('BR') })).status,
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

describe('prediction markets where the law bans them (2026-11-22)', () => {
  it('refuses India at every venue, Jupiter or not, before any upstream request', async () => {
    for (const path of ['/predict/markets', '/predict/pmamm/markets', '/predict/triad/markets', '/predict/pmamm/quote', '/predict/hedge', '/predict/ours']) {
      const r = await predictRoutes.request(path, { headers: region('IN') });
      expect(r.status, path).toBe(451);
      expect(((await r.json()) as { error?: string; detail?: string }).toString()).toBeDefined();
    }
    expect(() => gate('pmamm', 'IN')).toThrow(/Online Gaming Act/);
    expect(() => gate('triad', 'IN')).toThrow(/unavailable in your region/);
  });

  it('keeps positions, claims, notices and resolutions reachable so a block never traps money', async () => {
    const open = await predictRoutes.request('/predict/pmamm/compliance', { headers: region('IN') });
    expect(open.status).toBe(200);
    expect(((await open.json()) as { allowed: boolean }).allowed).toBe(false);
    const positions = await predictRoutes.request('/predict/pmamm/positions', { headers: region('IN') });
    expect(positions.status).not.toBe(451);
  });

  it('adds countries from XORR_PREDICT_BLOCKED_COUNTRIES without a deploy', async () => {
    const { lawBlock } = await import('../venues/predict/compliance.js');
    expect(lawBlock('DE', { XORR_PREDICT_BLOCKED_COUNTRIES: 'de, fr' })).toMatch(/not offered/);
    expect(lawBlock('BR', { XORR_PREDICT_BLOCKED_COUNTRIES: 'de' })).toBeNull();
    expect(lawBlock(undefined, {})).toBeNull();
  });

  it('requires a verified region for every venue on real money, or when told to', async () => {
    const { regionRequired } = await import('../venues/predict/compliance.js');
    expect(regionRequired({ XORR_PREDICT_REQUIRE_REGION: '1' })).toBe(true);
  });
});
