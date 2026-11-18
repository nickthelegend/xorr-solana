import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { eventCoder } from './triad.js';
import { markFromLogs, sampleIndices, windowMarks, type Mark } from './triad-history.js';
import { describeMeta, indexMeta, keepLoadingImages } from './triad-meta.js';

const fixture = createRequire(import.meta.url)('./triad-history.fixture.json') as Record<
  string,
  { market: string; signature: string; blockTime: number; mark?: number; logs: string[] }
>;

describe('markFromLogs (real Triad transactions)', () => {
  const coder = eventCoder();

  it('reads the mark a market order logged', () => {
    const lula = fixture.lula_fill!;
    expect(markFromLogs(lula.logs, lula.market, coder)).toBe(65.79);
    const btc = fixture.bitcoin_fill!;
    expect(markFromLogs(btc.logs, btc.market, coder)).toBe(40.09);
  });

  it('a resting order or cancel moves no mark', () => {
    const resting = fixture.lula_resting!;
    expect(markFromLogs(resting.logs, resting.market, coder)).toBeNull();
  });

  it('never takes another market’s event', () => {
    const lula = fixture.lula_fill!;
    expect(markFromLogs(lula.logs, '2447', coder)).toBeNull();
  });

  it('ignores data logged while another program runs', () => {
    const lula = fixture.lula_fill!;
    const elsewhere = lula.logs.map((l) =>
      l.startsWith('Program TRDwq3BN4mP3m9KsuNUWSN6QDff93VKGSwE95Jbr9Ss') ? l.replace('TRDwq3BN4mP3m9KsuNUWSN6QDff93VKGSwE95Jbr9Ss', '11111111111111111111111111111111') : l,
    );
    expect(markFromLogs(elsewhere, lula.market, coder)).toBeNull();
  });
});

describe('sampling and windows', () => {
  it('reads everything when the history is short, else the newest plus an even spread', () => {
    expect(sampleIndices(5, 90, 12)).toEqual([0, 1, 2, 3, 4]);
    const picked = sampleIndices(966, 90, 12);
    expect(picked.slice(0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(picked.at(-1)).toBe(965);
    expect(new Set(picked).size).toBe(picked.length);
    expect(picked.length).toBeLessThanOrEqual(102);
  });

  it('carries the last mark before a window in at its edge', () => {
    const marks: Mark[] = [
      [100, 50],
      [200, 55],
      [86_400 + 500, 60],
    ];
    const now = 86_400 + 1_000;
    expect(windowMarks(marks, '1d', now)).toEqual([
      [1_000, 55],
      [86_900, 60],
    ]);
    expect(windowMarks(marks, 'all', now)).toEqual(marks);
  });

  it('thins a long history to at most 160 points, keeping both ends', () => {
    const marks: Mark[] = Array.from({ length: 1_000 }, (_, i) => [i, 50] as Mark);
    const w = windowMarks(marks, 'all', 2_000);
    expect(w).toHaveLength(160);
    expect(w[0]![0]).toBe(0);
    expect(w.at(-1)![0]).toBe(999);
  });
});

describe('Triad listing labels', () => {
  it('maps categories and keeps only real side names', () => {
    expect(describeMeta({ category: { name: 'DEFI' }, yesSideName: 'Bitcoin', noSideName: 'Ibovespa' })).toMatchObject({
      category: 'crypto',
      yesLabel: 'Bitcoin',
      noLabel: 'Ibovespa',
    });
    expect(describeMeta({ category: { name: 'POLITICS' }, yesSideName: 'Sim', noSideName: 'Não' })).toMatchObject({
      category: 'politics',
      yesLabel: null,
      noLabel: null,
    });
    expect(describeMeta({ image: 'https://example.com/x.png' }).image).toBeNull();
  });

  it('gives a pool’s outcomes its category and trending tag where they have none', () => {
    const index = indexMeta([
      {
        id: '52',
        type: 'POOL',
        category: { name: 'POLITICS' },
        tags: [{ slug: 'trending' }],
        markets: [{ id: '2446', category: null }],
      },
      { id: '2993', type: 'SINGLE', category: { name: 'DEFI' }, markets: [{ id: '2993', category: { name: 'DEFI' } }] },
    ]);
    expect(index.pools.get('52')).toMatchObject({ category: 'politics', trending: true });
    expect(index.markets.get('2446')).toMatchObject({ category: 'politics' });
    expect(index.markets.get('2993')).toMatchObject({ category: 'crypto' });
  });

  it('drops images that do not load', async () => {
    const good = 'https://triad-bucket.nyc3.digitaloceanspaces.com/triad/good.png';
    const bad = 'https://triad-bucket.nyc3.digitaloceanspaces.com/triad/bad.png';
    const index = indexMeta([
      { id: '1', type: 'SINGLE', image: good, markets: [{ id: '1', image: good }] },
      { id: '2', type: 'SINGLE', image: bad, markets: [{ id: '2', image: bad }] },
    ]);
    // A local stand-in for the bucket's HEAD answers: the real bucket answers NoSuchBucket for every image today.
    const head = (async (url: string | URL | Request) =>
      new Response(null, {
        status: String(url) === good ? 200 : 404,
        headers: { 'content-type': String(url) === good ? 'image/png' : 'application/xml' },
      })) as typeof fetch;
    const kept = await keepLoadingImages(index, head);
    expect(kept.markets.get('1')!.image).toBe(good);
    expect(kept.markets.get('2')!.image).toBeNull();
  });
});
