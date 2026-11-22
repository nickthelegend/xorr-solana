import { describe, expect, it } from 'vitest';
import { luckCheck, luckCheckRoutes } from './luck-check.js';

describe('luckCheck', () => {
  it('finds how many tries a Sharpe survives, and that more tries than that read as luck', () => {
    const base = { sharpe: 2, periodsPerYear: 365, observations: 1500, skew: 0, kurtosis: 3, trialSharpeStdev: 1 };
    const one = luckCheck({ ...base, trials: 1 });
    expect(one.survivesTrials).toBeGreaterThan(1);
    expect(luckCheck({ ...base, trials: one.survivesTrials }).deflatedSharpe).toBeGreaterThanOrEqual(0.95);
    expect(luckCheck({ ...base, trials: one.survivesTrials + 1 }).deflatedSharpe).toBeLessThan(0.95);
  });

  it('says a weak Sharpe survives no tries at all', () => {
    expect(luckCheck({ sharpe: 0.2, periodsPerYear: 365, observations: 200, trials: 1, skew: 0, kurtosis: 3 }).survivesTrials).toBe(0);
  });
});

describe('GET /market/luck-check', () => {
  it('answers from the query string', async () => {
    const res = await luckCheckRoutes.request('/market/luck-check?sharpe=2&observations=1500&periodsPerYear=365&trials=10');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deflatedSharpe: number; trials: number };
    expect(body.trials).toBe(10);
    expect(body.deflatedSharpe).toBeGreaterThan(0);
  });

  it('refuses missing or impossible numbers with a readable reason', async () => {
    const res = await luckCheckRoutes.request('/market/luck-check?sharpe=abc&observations=3');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { detail: string }).detail).toMatch(/sharpe|observations/);
  });
});
