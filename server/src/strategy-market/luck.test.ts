import { describe, expect, it } from 'vitest';
import { THRESHOLDS, luckScore, verdictFor } from './luck.js';

describe('the verdict thresholds', () => {
  it('robust needs DSR ≥ 0.95, an out-of-sample gain and ten trades', () => {
    expect(verdictFor({ dsr: 0.95, oosReturn: 0.01, trades: 10 }).verdict).toBe('robust');
    expect(verdictFor({ dsr: 0.9499, oosReturn: 5, trades: 40 }).verdict).toBe('fragile');
    expect(verdictFor({ dsr: 0.99, oosReturn: 0, trades: 40 }).verdict).toBe('fragile');
    expect(verdictFor({ dsr: 0.99, oosReturn: 5, trades: 9 }).verdict).toBe('fragile');
  });

  it('likely luck: DSR under 0.5, under five trades, or an out-of-sample loss with DSR under 0.8', () => {
    expect(verdictFor({ dsr: 0.4999, oosReturn: 20, trades: 50 }).verdict).toBe('likely luck');
    expect(verdictFor({ dsr: 0.99, oosReturn: 20, trades: 4 }).verdict).toBe('likely luck');
    expect(verdictFor({ dsr: 0.79, oosReturn: -1, trades: 50 }).verdict).toBe('likely luck');
    expect(verdictFor({ dsr: 0.8, oosReturn: -1, trades: 50 }).verdict).toBe('fragile');
  });

  it('publishes the thresholds it uses', () => {
    expect(THRESHOLDS).toEqual({ robustDsr: 0.95, luckDsr: 0.5, oosLossDsr: 0.8, robustMinTrades: 10, luckMaxTrades: 5 });
  });
});

describe('the luck score', () => {
  const run = { sr: 0.08, T: 365, skew: -0.2, kurtosis: 5, trades: 30, oosReturn: 4 };

  it('the same backtest scores lower the more variants stand behind it', () => {
    const one = luckScore({ ...run, variantsTried: 1, trialSharpes: [] });
    const many = luckScore({ ...run, variantsTried: 50, trialSharpes: [] });
    expect(one.luckBenchmarkSharpe).toBe(0);
    expect(many.deflatedSharpe).toBeLessThan(one.deflatedSharpe);
    expect(many.variantsTried).toBe(50);
  });

  it("uses the recorded variants' spread when it is wider than the estimator's", () => {
    const narrow = luckScore({ ...run, variantsTried: 10, trialSharpes: [0.08, 0.081] });
    const wide = luckScore({ ...run, variantsTried: 10, trialSharpes: [-0.3, 0.4, 0.08] });
    expect(wide.luckBenchmarkSharpe).toBeGreaterThan(narrow.luckBenchmarkSharpe);
    expect(wide.deflatedSharpe).toBeLessThan(narrow.deflatedSharpe);
  });

  it('never counts fewer than one trial', () => {
    expect(luckScore({ ...run, variantsTried: 0, trialSharpes: [] }).variantsTried).toBe(1);
  });
});
