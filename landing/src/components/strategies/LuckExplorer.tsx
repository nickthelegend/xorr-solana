"use client";

import { useId, useMemo, useState } from "react";

/** Acklam's inverse normal CDF (about 1e-9 relative error). The server adds a Halley step; a picture does not need it. */
function invPhi(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  let x: number;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - lo) {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  return x;
}

const GAMMA = 0.5772156649015329;

/** SR₀ in units of √V: the Sharpe the best of N worthless variants shows by luck (Bailey & López de Prado, 2014). */
function benchmark(n: number): number {
  if (n <= 1) return 0;
  return (1 - GAMMA) * invPhi(1 - 1 / n) + GAMMA * invPhi(1 - 1 / (n * Math.E));
}

const MAX_N = 100;
/** The plot's height in viewBox units; the width is 100. */
const H = 52;
const Y_MAX = 2.6;

/**
 * The luck benchmark, explorable. The formula is the one the Strategy Market uses (docs/v2/STRATEGY-MARKET.md §2);
 * the spread of the variants' Sharpe ratios is set to 1 so the number reads as "how many spreads above zero".
 */
export function LuckExplorer() {
  const [n, setN] = useState(27);
  const id = useId();
  const sr0 = benchmark(n);
  const points = useMemo(() => {
    const pts: string[] = [];
    for (let i = 1; i <= MAX_N; i++) {
      const x = ((i - 1) / (MAX_N - 1)) * 100;
      const y = H - (benchmark(i) / Y_MAX) * H;
      pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    }
    return pts.join(" ");
  }, []);
  const cx = ((n - 1) / (MAX_N - 1)) * 100;
  const cy = H - (sr0 / Y_MAX) * H;

  return (
    <div className="grid gap-8 rounded-[32px] bg-panel p-6 sm:p-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
      <div>
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent">Try the luck benchmark</p>
        <h2 className="mt-3 text-balance text-[clamp(1.6rem,3.2vw,2.4rem)] font-semibold leading-[1.05] tracking-[-0.045em] text-ink">
          The more you try, the higher the bar.
        </h2>
        <p className="mt-4 text-[15px] leading-[1.65] text-ink/60">
          Try enough variants of a worthless idea and the best one will look good by chance. The Deflated Sharpe Ratio asks a
          strategy to beat that lucky best, so the bar rises with every variant its author ran.
        </p>
        <label htmlFor={id} className="mt-8 flex items-baseline justify-between text-[14px] font-semibold text-ink">
          Variants tried
          <span className="text-[28px] tabular-nums tracking-[-0.03em]">{n}</span>
        </label>
        <input
          id={id}
          type="range"
          min={1}
          max={MAX_N}
          value={n}
          onChange={(e) => setN(Number(e.target.value))}
          className="mt-3 h-11 w-full cursor-pointer accent-[#AB9FF2]"
          aria-valuetext={`${n} variants tried, luck benchmark ${sr0.toFixed(2)}`}
        />
        <div className="mt-6 rounded-[22px] bg-black/45 p-5">
          <p className="text-[13px] text-ink/50">Sharpe the best worthless variant shows by luck</p>
          <p className="mt-1 text-[44px] font-semibold leading-none tracking-[-0.05em] text-accent tabular-nums">{sr0.toFixed(2)}</p>
          <p className="mt-2 text-[12.5px] leading-[1.5] text-ink/45">
            In units of the spread of the variants&apos; Sharpe ratios. With one variant there is no selection, so the bar is
            zero. The Strategy Market counts every compose, backtest and fork, across forks and fresh starts.
          </p>
        </div>
      </div>
      <figure>
        <svg viewBox={`-7 -4 110 ${H + 12}`} className="w-full" role="img" aria-label={`Luck benchmark rising with variants tried; at ${n} variants it is ${sr0.toFixed(2)}`}>
          {[0, 1, 2].map((v) => {
            const y = H - (v / Y_MAX) * H;
            return (
              <g key={v}>
                <line x1={0} x2={100} y1={y} y2={y} stroke="rgba(247,247,248,0.07)" strokeWidth={0.3} />
                <text x={-2} y={y + 1} fill="rgba(247,247,248,0.35)" fontSize={2.6} textAnchor="end">{v}</text>
              </g>
            );
          })}
          <polyline points={points} fill="none" stroke="#AB9FF2" strokeWidth={0.9} strokeLinejoin="round" strokeLinecap="round" />
          <line x1={cx} x2={cx} y1={cy} y2={H} stroke="rgba(171,159,242,0.45)" strokeWidth={0.35} strokeDasharray="1 1" />
          <circle cx={cx} cy={cy} r={1.6} fill="#AB9FF2" stroke="#0f0f12" strokeWidth={0.6} />
          <text x={0} y={H + 6} fill="rgba(247,247,248,0.4)" fontSize={2.6}>1 variant</text>
          <text x={100} y={H + 6} fill="rgba(247,247,248,0.4)" fontSize={2.6} textAnchor="end">{MAX_N} variants</text>
        </svg>
        <figcaption className="mt-3 font-mono text-[12px] leading-relaxed text-ink/45">
          SR₀ = √V · ((1−γ) Φ⁻¹(1 − 1/N) + γ Φ⁻¹(1 − 1/(N·e))), with √V = 1 here and γ the Euler–Mascheroni constant.
        </figcaption>
      </figure>
    </div>
  );
}
