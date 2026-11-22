/**
 * The luck check (2026-11-22): the Deflated Sharpe Ratio for any backtest, ours or anyone else's.
 *
 * A Sharpe ratio picked as the best of N tries is biased upward; Bailey and López de Prado (2014) give the Sharpe the
 * best of N lucky tries would show and the probability that the true Sharpe beats it. `luck.ts` applies it to XORR's
 * own listings with the variants their authors really tried; this applies it to numbers someone types in, for the
 * public page (`GET /market/luck-check`) and the MCP tool (`mcp/routes.ts`).
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { THRESHOLDS } from './luck.js';
import { deflatedSharpe, sharpeVariance } from './stats.js';

export const LuckArgs = z.object({
  sharpe: z.number().min(-50).max(50),
  periodsPerYear: z.number().positive().max(600_000).default(365),
  observations: z.number().int().min(10).max(50_000_000),
  trials: z.number().int().min(1).max(1_000_000_000).default(1),
  skew: z.number().min(-50).max(50).default(0),
  kurtosis: z.number().min(1).max(1_000).default(3),
  trialSharpeStdev: z.number().min(0).max(100).optional(),
});

export function luckCheck(a: z.infer<typeof LuckArgs>) {
  const root = Math.sqrt(a.periodsPerYear);
  const sr = a.sharpe / root;
  const own = sharpeVariance(sr, a.observations, a.skew, a.kurtosis);
  const variance = a.trialSharpeStdev !== undefined ? (a.trialSharpeStdev / root) ** 2 : Number.isFinite(own) ? own : 0;
  const { dsr, benchmark } = deflatedSharpe({ sr, T: a.observations, skew: a.skew, kurtosis: a.kurtosis, trials: a.trials, trialVariance: variance });
  const p = Number.isFinite(dsr) ? dsr : 0;
  const passes = (trials: number) => {
    const r = deflatedSharpe({ sr, T: a.observations, skew: a.skew, kurtosis: a.kurtosis, trials, trialVariance: variance }).dsr;
    return Number.isFinite(r) && r >= THRESHOLDS.robustDsr;
  };
  // The most tries this Sharpe could have come from and still read as skill: a bisection on the trial count.
  let survivesTrials = 0;
  if (passes(1)) {
    let lo = 1;
    let hi = 2;
    while (hi <= 1e12 && passes(hi)) {
      lo = hi;
      hi *= 2;
    }
    if (hi > 1e12) survivesTrials = 1e12;
    else {
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (passes(mid)) lo = mid;
        else hi = mid;
      }
      survivesTrials = lo;
    }
  }
  const reading =
    p >= THRESHOLDS.robustDsr
      ? 'Likely skill: the Sharpe stands clear of what this many lucky tries would produce.'
      : p >= THRESHOLDS.luckDsr
        ? 'Unclear: not enough evidence either way. Wait for a live record.'
        : 'Likely luck: the best of this many random tries would look about this good.';
  return {
    deflatedSharpe: Number(p.toFixed(4)),
    luckBenchmarkSharpeAnnualised: Number((benchmark * root).toFixed(3)),
    sharpeAnnualised: a.sharpe,
    trials: a.trials,
    observations: a.observations,
    /** The most variants this Sharpe could be the best of and still read as likely skill (0: not even one). */
    survivesTrials,
    varianceSource: a.trialSharpeStdev !== undefined ? 'trialSharpeStdev (spread of the tried variants)' : "the estimate's own noise (lenient: pass trialSharpeStdev when known)",
    reading,
    caveat:
      'This tests selection luck only. It cannot see look-ahead bias, unrealistic fills, missing costs or a market that changed; only a sealed live record can. Not investment advice.',
  };
}


/** The public page's read: the same check from a query string. Public (`auth/middleware.ts`), under the market rate limit. */
export const luckCheckRoutes = new Hono();

luckCheckRoutes.get('/market/luck-check', (c) => {
  const q = c.req.query();
  const n = (k: string) => (q[k] === undefined || q[k] === '' ? undefined : Number(q[k]));
  const parsed = LuckArgs.safeParse({
    sharpe: n('sharpe'),
    periodsPerYear: n('periodsPerYear'),
    observations: n('observations'),
    trials: n('trials'),
    skew: n('skew'),
    kurtosis: n('kurtosis'),
    trialSharpeStdev: n('trialSharpeStdev'),
  });
  if (!parsed.success) {
    return c.json({ error: 'invalid', detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, 400);
  }
  return c.json(luckCheck(parsed.data));
});
