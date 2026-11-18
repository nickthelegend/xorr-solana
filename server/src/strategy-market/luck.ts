/**
 * The honest luck score (2026-11-18): how much of a backtest is skill and how much is the author having tried enough
 * variants that one of them was bound to look good.
 *
 * Three readings, one verdict:
 *
 *  1. **variantsTried** — every distinct rule set this author produced through compose or backtest on the same
 *     instrument and timeframe, across all their lineages, plus every variant anyone produced in this strategy's
 *     lineage (so a fork inherits its parent's search, and starting a fresh lineage does not reset the count).
 *     Re-running identical rules is not a new trial and is not counted twice.
 *  2. **deflatedSharpe** — Bailey and López de Prado's DSR (2014): the probability that the strategy's true Sharpe is
 *     above the Sharpe the best of `variantsTried` worthless variants would show by luck, given this backtest's length,
 *     skewness and fat tails. The variance of trial Sharpes is the sample variance of the variants actually recorded
 *     when there are at least two, and never less than the estimator's own variance (Bailey and López de Prado 2012,
 *     eq. 3) — with one recorded variant that is the only honest figure there is.
 *  3. **oosReturn** — the walk-forward: a small parameter sweep is tuned on the first 70% of bars only, and the chosen
 *     variant is then run on the last 30%, which nothing was chosen on. Its return there is out-of-sample.
 *
 * Verdict thresholds (documented in docs/v2/STRATEGY-MARKET.md, tested in luck.test.ts):
 *
 *  - `robust`      DSR ≥ 0.95, an out-of-sample return above zero, and at least 10 closed trades in the backtest.
 *  - `likely luck` DSR < 0.50, or fewer than 5 closed trades, or an out-of-sample return at or below zero with a DSR
 *                  under 0.80.
 *  - `fragile`     everything in between.
 */
import { deflatedSharpe, sharpeVariance } from './stats.js';

export type Verdict = 'robust' | 'fragile' | 'likely luck';

export const THRESHOLDS = {
  robustDsr: 0.95,
  luckDsr: 0.5,
  oosLossDsr: 0.8,
  robustMinTrades: 10,
  luckMaxTrades: 5,
} as const;

export type Luck = {
  variantsTried: number;
  deflatedSharpe: number;
  /** The per-period Sharpe the best of `variantsTried` trials would show by luck (DSR's benchmark). */
  luckBenchmarkSharpe: number;
  oosReturn: number;
  verdict: Verdict;
  why: string;
};

export function verdictFor(input: { dsr: number; oosReturn: number; trades: number }): { verdict: Verdict; why: string } {
  const { dsr, oosReturn, trades } = input;
  const t = THRESHOLDS;
  if (trades < t.luckMaxTrades) return { verdict: 'likely luck', why: `Only ${trades} closed trade${trades === 1 ? '' : 's'}: too few to tell a rule from a coincidence.` };
  if (dsr < t.luckDsr) return { verdict: 'likely luck', why: `Deflated Sharpe ${dsr.toFixed(2)}: under ${t.luckDsr}, the result is what trying this many variants produces by chance.` };
  if (oosReturn <= 0 && dsr < t.oosLossDsr) {
    return { verdict: 'likely luck', why: `It lost ${Math.abs(oosReturn).toFixed(2)}% on the 30% of history it was not tuned on, and the deflated Sharpe is ${dsr.toFixed(2)}.` };
  }
  if (dsr >= t.robustDsr && oosReturn > 0 && trades >= t.robustMinTrades) {
    return { verdict: 'robust', why: `Deflated Sharpe ${dsr.toFixed(2)} after ${'{n}'} variants, and it made ${oosReturn.toFixed(2)}% on history it was not tuned on.` };
  }
  return {
    verdict: 'fragile',
    why:
      oosReturn <= 0
        ? `A deflated Sharpe of ${dsr.toFixed(2)}, but it did not make money on the 30% of history it was not tuned on.`
        : trades < t.robustMinTrades
          ? `Promising (deflated Sharpe ${dsr.toFixed(2)}), but ${trades} trades is not yet a record.`
          : `A deflated Sharpe of ${dsr.toFixed(2)}: better than chance, short of ${t.robustDsr}.`,
  };
}

export function luckScore(input: {
  /** The full backtest's per-period Sharpe, its length and its moments. */
  sr: number;
  T: number;
  skew: number;
  kurtosis: number;
  trades: number;
  variantsTried: number;
  /** Per-period Sharpe ratios of the variants recorded for this author, instrument and timeframe. */
  trialSharpes: readonly number[];
  oosReturn: number;
}): Luck {
  const n = Math.max(1, input.variantsTried);
  const own = sharpeVariance(input.sr, input.T, input.skew, input.kurtosis);
  let sample = 0;
  const xs = input.trialSharpes.filter((x) => Number.isFinite(x));
  if (xs.length >= 2) {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    sample = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  }
  const variance = Math.max(sample, Number.isFinite(own) ? own : 0);
  const { dsr, benchmark } = deflatedSharpe({ sr: input.sr, T: input.T, skew: input.skew, kurtosis: input.kurtosis, trials: n, trialVariance: variance });
  const safeDsr = Number.isFinite(dsr) ? dsr : 0;
  const v = verdictFor({ dsr: safeDsr, oosReturn: input.oosReturn, trades: input.trades });
  return {
    variantsTried: n,
    deflatedSharpe: Number(safeDsr.toFixed(4)),
    luckBenchmarkSharpe: Number(benchmark.toFixed(6)),
    oosReturn: Number(input.oosReturn.toFixed(2)),
    verdict: v.verdict,
    why: v.why.replace('{n}', String(n)),
  };
}
