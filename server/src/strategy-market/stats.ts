/**
 * The numbers behind a backtest and its luck score: indicators, performance metrics, and the Deflated Sharpe Ratio.
 *
 * Pure functions, no I/O, so each one is tested against known values (`stats.test.ts`).
 *
 * References
 *  - D. H. Bailey and M. López de Prado, "The Sharpe Ratio Efficient Frontier", Journal of Risk 15(2), 2012 — the
 *    Probabilistic Sharpe Ratio (PSR) and the variance of an estimated Sharpe ratio under non-normal returns.
 *  - D. H. Bailey and M. López de Prado, "The Deflated Sharpe Ratio: Correcting for Selection Bias, Backtest
 *    Overfitting and Non-Normality", Journal of Portfolio Management 40(5), 2014 — the expected maximum Sharpe ratio of
 *    N trials and the DSR itself.
 *  - P. J. Acklam, "An algorithm for computing the inverse normal cumulative distribution function" (2003) — the
 *    inverse normal used for the expected maximum.
 *  - W. J. Cody, "Rational Chebyshev approximations for the error function", Math. Comp. 23 (1969) — erf/erfc.
 */

// ── Indicators ──────────────────────────────────────────────────────────────

/** Simple moving average; NaN until `period` values exist. */
export function sma(xs: readonly number[], period: number): number[] {
  const out = new Array<number>(xs.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i]!;
    if (i >= period) sum -= xs[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Exponential moving average, seeded with the SMA of the first `period` values; NaN before that. */
export function ema(xs: readonly number[], period: number): number[] {
  const out = new Array<number>(xs.length).fill(NaN);
  if (xs.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += xs[i]!;
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < xs.length; i++) {
    prev = xs[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder's RSI (J. W. Wilder, New Concepts in Technical Trading Systems, 1978); NaN for the first `period` bars. */
export function rsi(closes: readonly number[], period: number): number[] {
  const out = new Array<number>(closes.length).fill(NaN);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const at = () => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss));
  out[period] = at();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = at();
  }
  return out;
}

// ── Moments and metrics ─────────────────────────────────────────────────────

export function mean(xs: readonly number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Sample standard deviation (n − 1). */
export function stdev(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Skewness and (non-excess) kurtosis, population moments: a normal series is (0, 3). */
export function moments(xs: readonly number[]): { skew: number; kurtosis: number } {
  const n = xs.length;
  if (n < 3) return { skew: 0, kurtosis: 3 };
  const m = mean(xs);
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of xs) {
    const d = x - m;
    m2 += d * d;
    m3 += d * d * d;
    m4 += d * d * d * d;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (m2 === 0) return { skew: 0, kurtosis: 3 };
  return { skew: m3 / m2 ** 1.5, kurtosis: m4 / (m2 * m2) };
}

/** Per-period Sharpe ratio (risk-free rate zero): the mean return over its standard deviation. */
export function periodSharpe(returns: readonly number[]): number {
  const sd = stdev(returns);
  return sd === 0 ? 0 : mean(returns) / sd;
}

/** Annualised Sharpe from per-bar returns. */
export function sharpe(returns: readonly number[], barsPerYear: number): number {
  return periodSharpe(returns) * Math.sqrt(barsPerYear);
}

/**
 * Annualised Sortino ratio (F. A. Sortino and R. van der Meer, 1991), target 0: the mean return over the downside
 * deviation sqrt(mean(min(r, 0)²)), taken over every bar so a quiet bar counts as no downside.
 */
export function sortino(returns: readonly number[], barsPerYear: number): number {
  if (returns.length < 2) return 0;
  const down = Math.sqrt(returns.reduce((a, r) => a + Math.min(r, 0) ** 2, 0) / returns.length);
  if (down === 0) return 0;
  return (mean(returns) / down) * Math.sqrt(barsPerYear);
}

/** The deepest fall from a running peak, as a positive percentage: 25 is a 25% drawdown. */
export function maxDrawdownPct(equity: readonly number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of equity) {
    if (v > peak) peak = v;
    if (peak > 0) worst = Math.max(worst, ((peak - v) / peak) * 100);
  }
  return worst;
}

/** Compound annual growth from a start value, an end value and the span between them. */
export function cagrPct(start: number, end: number, spanMs: number): number {
  if (!(start > 0) || !(end > 0) || !(spanMs > 0)) return 0;
  const years = spanMs / (365 * 86_400_000);
  return (Math.pow(end / start, 1 / years) - 1) * 100;
}

/** Per-bar simple returns of an equity series. */
export function returnsOf(equity: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < equity.length; i++) {
    const prev = equity[i - 1]!;
    out.push(prev > 0 ? equity[i]! / prev - 1 : 0);
  }
  return out;
}

// ── The normal distribution ─────────────────────────────────────────────────

/** erfc(x), Cody's rational approximations; relative error below 1e-15 across the line. */
export function erfc(x: number): number {
  const z = Math.abs(x);
  let r: number;
  if (z < 0.5) {
    r = 1 - erfSmall(z);
  } else if (z < 4) {
    const p = [3.004592610201616e2, 4.519189537118729e2, 3.393208167343437e2, 1.529892850469404e2, 4.316222722205674e1, 7.211758250883094, 5.641955174789740e-1, -1.368648573827167e-7];
    const q = [3.004592609569833e2, 7.909509253278980e2, 9.313540948506096e2, 6.389802644656312e2, 2.775854447439876e2, 7.700015293522947e1, 1.278272731962942e1, 1];
    let num = 0;
    let den = 0;
    for (let i = p.length - 1; i >= 0; i--) {
      num = num * z + p[i]!;
      den = den * z + q[i]!;
    }
    r = Math.exp(-z * z) * (num / den);
  } else {
    const p = [-2.99610707703542174e-3, -4.94730910623250734e-2, -2.26956593539686930e-1, -2.78661308609647788e-1, -2.23192459734184686e-2];
    const q = [1.06209230528467918e-2, 1.91308926107829841e-1, 1.05167510706793207, 1.98733201817135256, 1];
    const zi = 1 / (z * z);
    let num = 0;
    let den = 0;
    for (let i = p.length - 1; i >= 0; i--) {
      num = num * zi + p[i]!;
      den = den * zi + q[i]!;
    }
    r = (Math.exp(-z * z) / z) * (1 / Math.sqrt(Math.PI) + zi * (num / den));
  }
  return x < 0 ? 2 - r : r;
}

function erfSmall(z: number): number {
  const p = [3.20937758913846947e3, 3.77485237685302021e2, 1.13864154151050156e2, 3.16112374387056560, 1.85777706184603153e-1];
  const q = [2.84423683343917062e3, 1.28261652607737228e3, 2.44024637934444173e2, 2.36012909523441209e1, 1];
  const t = z * z;
  let num = 0;
  let den = 0;
  for (let i = p.length - 1; i >= 0; i--) {
    num = num * t + p[i]!;
    den = den * t + q[i]!;
  }
  return (z * num) / den;
}

/** The standard normal CDF Φ(x). */
export function normCdf(x: number): number {
  return 0.5 * erfc(-x / Math.SQRT2);
}

/** The inverse standard normal CDF Φ⁻¹(p), Acklam's algorithm refined by one Halley step. */
export function normInv(p: number): number {
  if (!(p > 0 && p < 1)) {
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    return NaN;
  }
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  let x: number;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  } else if (p <= 1 - lo) {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  // One Halley step against the precise CDF takes the error from ~1e-9 to machine precision.
  const e = normCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

// ── The luck score ──────────────────────────────────────────────────────────

/** The Euler–Mascheroni constant. */
export const EULER_GAMMA = 0.5772156649015329;

/**
 * The variance of an estimated per-period Sharpe ratio under non-normal returns (Bailey and López de Prado 2012, eq. 3,
 * after Mertens 2002): (1 − γ₃·SR + (γ₄ − 1)/4 · SR²) / (T − 1).
 */
export function sharpeVariance(sr: number, T: number, skew: number, kurtosis: number): number {
  if (T < 2) return Infinity;
  return Math.max(0, 1 - skew * sr + ((kurtosis - 1) / 4) * sr * sr) / (T - 1);
}

/**
 * The Probabilistic Sharpe Ratio: the probability that the true per-period Sharpe exceeds `benchmark`, given an
 * estimate `sr` from `T` returns with the given skewness and kurtosis.
 */
export function probabilisticSharpe(sr: number, benchmark: number, T: number, skew: number, kurtosis: number): number {
  if (T < 2) return 0;
  const denom = Math.sqrt(Math.max(1e-12, 1 - skew * sr + ((kurtosis - 1) / 4) * sr * sr));
  return normCdf(((sr - benchmark) * Math.sqrt(T - 1)) / denom);
}

/**
 * The Sharpe ratio the best of N independent trials would show by luck alone (Bailey and López de Prado 2014, eq. 8):
 * sqrt(V) · ((1 − γ) Φ⁻¹(1 − 1/N) + γ Φ⁻¹(1 − 1/(N·e))), where V is the variance of the trials' Sharpe ratios.
 * With one trial there is no selection, so the benchmark is zero.
 */
export function expectedMaxSharpe(trials: number, variance: number): number {
  if (!(trials > 1) || !(variance > 0)) return 0;
  return (
    Math.sqrt(variance) *
    ((1 - EULER_GAMMA) * normInv(1 - 1 / trials) + EULER_GAMMA * normInv(1 - 1 / (trials * Math.E)))
  );
}

export type DeflatedSharpeInput = {
  /** The strategy's per-period (not annualised) Sharpe ratio. */
  sr: number;
  /** How many returns it was measured on. */
  T: number;
  skew: number;
  /** Non-excess kurtosis: a normal series is 3. */
  kurtosis: number;
  /** How many variants were tried before this one was chosen. */
  trials: number;
  /** The variance of the per-period Sharpe ratios across those trials. */
  trialVariance: number;
};

/** DSR = PSR(SR₀) with SR₀ the expected maximum Sharpe of `trials` trials. Returns the benchmark it used as well. */
export function deflatedSharpe(input: DeflatedSharpeInput): { dsr: number; benchmark: number } {
  const benchmark = expectedMaxSharpe(input.trials, input.trialVariance);
  return { dsr: probabilisticSharpe(input.sr, benchmark, input.T, input.skew, input.kurtosis), benchmark };
}
