import { describe, expect, it } from 'vitest';
import { within } from './deadline.js';
import { PredictionError } from './shared.js';

const after = <T>(ms: number, value: T) => new Promise<T>((r) => setTimeout(() => r(value), ms));

describe('within: a venue bounded in a combined list', () => {
  it('passes a read that answers in time through unchanged', async () => {
    await expect(within(after(5, ['a']), 200, 'triad')).resolves.toEqual(['a']);
  });

  it('reports a slow venue as still loading at the deadline, without waiting for it', async () => {
    const t0 = Date.now();
    const slow = after(400, ['late']);
    const e = await within(slow, 50, 'world').catch((x: unknown) => x);
    expect(Date.now() - t0).toBeLessThan(300);
    expect(e).toBeInstanceOf(PredictionError);
    expect((e as Error).message).toBe('world is still loading; it will be in the list on a later refresh');
    // The read itself is not cancelled: it still lands, for the venue's cache and the next request.
    await expect(slow).resolves.toEqual(['late']);
  });

  it('passes a venue failure through, and a late failure is never unhandled', async () => {
    await expect(within(Promise.reject(new PredictionError('down', 502)), 200, 'pmamm')).rejects.toThrow('down');
    const lateFailure = new Promise((_, reject) => setTimeout(() => reject(new Error('late failure')), 60));
    await expect(within(lateFailure, 10, 'world')).rejects.toThrow('still loading');
    await new Promise((r) => setTimeout(r, 100));
  });
});
