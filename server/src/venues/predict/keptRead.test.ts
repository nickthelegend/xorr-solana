import { describe, expect, it } from 'vitest';
import { keptRead } from './keptRead.js';

function clock() {
  let t = 1_000;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('keptRead', () => {
  it('waits for the first read, then answers from it while fresh', async () => {
    const c = clock();
    let reads = 0;
    const r = keptRead(async () => ++reads, { fresh: 60, usable: 600, now: c.now });
    expect(await r.get()).toBe(1);
    c.advance(30);
    expect(await r.get()).toBe(1);
    expect(reads).toBe(1);
  });

  it('answers stale at once and refreshes behind it', async () => {
    const c = clock();
    let reads = 0;
    const r = keptRead(async () => ++reads, { fresh: 60, usable: 600, now: c.now });
    await r.get();
    c.advance(100);
    expect(await r.get()).toBe(1);
    await settle();
    expect(reads).toBe(2);
    expect(await r.get()).toBe(2);
  });

  it('makes the caller wait once the last answer is too old to use', async () => {
    const c = clock();
    let reads = 0;
    const r = keptRead(async () => ++reads, { fresh: 60, usable: 600, now: c.now });
    await r.get();
    c.advance(700);
    expect(await r.get()).toBe(2);
  });

  it('keeps the last good answer when a refresh fails', async () => {
    const c = clock();
    let fail = false;
    let reads = 0;
    const r = keptRead(
      async () => {
        reads += 1;
        if (fail) throw new Error('RPC 429');
        return reads;
      },
      { fresh: 60, usable: 600, now: c.now },
    );
    await r.get();
    fail = true;
    c.advance(100);
    expect(await r.get()).toBe(1);
    await settle();
    expect(await r.get()).toBe(1);
  });

  it('surfaces the failure when there is nothing to fall back on', async () => {
    const r = keptRead(async () => Promise.reject(new Error('down')), { fresh: 60, usable: 600 });
    await expect(r.get()).rejects.toThrow('down');
  });

  it('shares one read between callers that arrive together', async () => {
    let reads = 0;
    const r = keptRead(
      () => new Promise<number>((res) => setTimeout(() => res(++reads), 5)),
      { fresh: 60, usable: 600 },
    );
    const [a, b] = await Promise.all([r.get(), r.get()]);
    expect([a, b, reads]).toEqual([1, 1, 1]);
  });
});
