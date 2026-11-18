/**
 * The luck score's math against published values, and the indicators against hand-worked series.
 */
import { describe, expect, it } from 'vitest';
import {
  cagrPct,
  deflatedSharpe,
  ema,
  expectedMaxSharpe,
  maxDrawdownPct,
  moments,
  normCdf,
  normInv,
  periodSharpe,
  probabilisticSharpe,
  rsi,
  sharpe,
  sharpeVariance,
  sma,
  sortino,
} from './stats.js';

describe('the normal distribution', () => {
  it('Φ matches tabulated values to 1e-12', () => {
    // Reference values from scipy.stats.norm.cdf.
    for (const [x, want] of [
      [0, 0.5],
      [1.96, 0.9750021048517795],
      [-1, 0.15865525393145707],
      [3, 0.9986501019683699],
      [-5, 2.866515718791939e-7],
      [0.3, 0.6179114221889527],
    ] as const) {
      expect(Math.abs(normCdf(x) - want) / want).toBeLessThan(1e-12);
    }
  });

  it('Φ⁻¹ inverts Φ and matches tabulated quantiles', () => {
    expect(normInv(0.975)).toBeCloseTo(1.959963984540054, 12);
    expect(normInv(0.99)).toBeCloseTo(2.3263478740408408, 12);
    expect(normInv(0.5)).toBe(0);
    expect(normInv(0.001)).toBeCloseTo(-3.090232306167813, 11);
    for (const p of [1e-6, 0.01, 0.3, 0.7, 0.999]) expect(normCdf(normInv(p))).toBeCloseTo(p, 12);
  });
});

describe('the Deflated Sharpe Ratio (Bailey and López de Prado 2014)', () => {
  /*
   * The paper's numerical example: an annualised Sharpe of 2.5 over five years of daily returns (T = 1250, 250 a year),
   * skewness −3, kurtosis 10, chosen as the best of N = 100 trials whose annualised Sharpe ratios have variance 0.5.
   * The paper reports the expected maximum Sharpe SR₀ ≈ 0.1132 (per period) and DSR ≈ 0.9004.
   */
  const input = { sr: 2.5 / Math.sqrt(250), T: 1250, skew: -3, kurtosis: 10, trials: 100, trialVariance: 0.5 / 250 };

  it("reproduces the paper's expected maximum Sharpe", () => {
    expect(expectedMaxSharpe(input.trials, input.trialVariance)).toBeCloseTo(0.1132, 4);
  });

  it("reproduces the paper's DSR of 0.9004", () => {
    const { dsr, benchmark } = deflatedSharpe(input);
    expect(benchmark).toBeCloseTo(0.1132, 4);
    expect(dsr).toBeCloseTo(0.9004, 3);
  });

  it('one trial has no selection to deflate: the benchmark is zero and DSR is PSR(0)', () => {
    const one = deflatedSharpe({ ...input, trials: 1 });
    expect(one.benchmark).toBe(0);
    expect(one.dsr).toBeCloseTo(probabilisticSharpe(input.sr, 0, input.T, input.skew, input.kurtosis), 12);
  });

  it('more trials means a higher bar and a lower DSR', () => {
    const dsrs = [2, 10, 100, 1000].map((trials) => deflatedSharpe({ ...input, trials }).dsr);
    for (let i = 1; i < dsrs.length; i++) expect(dsrs[i]!).toBeLessThan(dsrs[i - 1]!);
  });

  it('fat tails and negative skew make the same Sharpe less convincing', () => {
    const normal = probabilisticSharpe(0.1, 0, 250, 0, 3);
    const ugly = probabilisticSharpe(0.1, 0, 250, -2, 12);
    expect(ugly).toBeLessThan(normal);
  });

  it('the Sharpe estimator variance is (1 − γ₃SR + (γ₄−1)/4 SR²)/(T−1)', () => {
    expect(sharpeVariance(0.1, 101, 0, 3)).toBeCloseTo((1 + 0.5 * 0.01) / 100, 15);
  });
});

describe('metrics', () => {
  it('max drawdown is the deepest fall from a running peak, as a positive percent', () => {
    expect(maxDrawdownPct([100, 120, 90, 130, 117])).toBeCloseTo(25, 12);
    expect(maxDrawdownPct([1, 2, 3])).toBe(0);
  });

  it('Sharpe and Sortino annualise per-period ratios', () => {
    const r = [0.01, -0.005, 0.02, 0, -0.01, 0.015];
    expect(sharpe(r, 365)).toBeCloseTo(periodSharpe(r) * Math.sqrt(365), 12);
    const down = Math.sqrt((0.005 ** 2 + 0.01 ** 2) / r.length);
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    expect(sortino(r, 365)).toBeCloseTo((m / down) * Math.sqrt(365), 12);
  });

  it('CAGR over one year is the plain return', () => {
    expect(cagrPct(100, 150, 365 * 86_400_000)).toBeCloseTo(50, 10);
    expect(cagrPct(100, 121, 2 * 365 * 86_400_000)).toBeCloseTo(10, 10);
  });

  it('moments of a symmetric series: zero skew', () => {
    const m = moments([-2, -1, 0, 1, 2]);
    expect(m.skew).toBeCloseTo(0, 12);
    expect(m.kurtosis).toBeCloseTo(1.7, 12);
  });
});

describe('indicators', () => {
  it('SMA over a window', () => {
    const s = sma([1, 2, 3, 4, 5], 3);
    expect(s.slice(0, 2).every(Number.isNaN)).toBe(true);
    expect(s.slice(2)).toEqual([2, 3, 4]);
  });

  it('EMA is seeded with the SMA and then weights 2/(n+1)', () => {
    const e = ema([2, 4, 6, 8], 3);
    expect(e[2]).toBe(4);
    expect(e[3]).toBeCloseTo(8 * 0.5 + 4 * 0.5, 12);
  });

  it("Wilder's RSI: a one-way series is 100 or 0, and a hand-worked case", () => {
    expect(rsi([1, 2, 3, 4, 5, 6], 3)[5]).toBe(100);
    expect(rsi([6, 5, 4, 3, 2, 1], 3)[5]).toBe(0);
    // Changes +1, +1, −1 → avg gain 2/3, avg loss 1/3 → RS 2 → RSI 66.67; next change +2: gain (2/3·2+2)/3 = 10/9, loss 2/9.
    const r = rsi([10, 11, 12, 11, 13], 3);
    expect(r[3]).toBeCloseTo(100 - 100 / 3, 10);
    expect(r[4]).toBeCloseTo(100 - 100 / (1 + 5), 10);
  });
});
