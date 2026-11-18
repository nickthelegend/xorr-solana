/**
 * Geometry for the chance chart on the prediction market page (2026-11-18), Polymarket's layout: each outcome's line
 * runs left to right and ends in a dot, and its name and chance sit in a column right of the dot, at the dot's height.
 *
 * A mark is the venue's price after a fill, and it holds until the next fill, so lines are drawn as steps rather than
 * slopes between fills that never traded at the prices in between. Pure functions; the component draws them.
 */

/** [unix seconds, chance in percent]. */
export type Mark = readonly [number, number];

/** The marks in time order, ending at `now` with the current chance where there is one. Pure. */
export function seriesToNow(marks: readonly Mark[], current: number | null, nowSec: number): Mark[] {
  const sorted = [...marks].filter((m) => Number.isFinite(m[0]) && Number.isFinite(m[1])).sort((a, b) => a[0] - b[0]);
  const last = sorted.at(-1);
  if (current != null && Number.isFinite(current)) {
    if (!last || last[0] < nowSec) sorted.push([nowSec, current]);
  } else if (last && last[0] < nowSec) {
    // No live price: the last mark still holds now.
    sorted.push([nowSec, last[1]]);
  }
  return sorted;
}

export type Domain = { t0: number; t1: number; lo: number; hi: number };

/**
 * The time and chance ranges every line fits in. The chance range is padded and at least 20 points tall, so a line that
 * barely moved reads as barely moving instead of filling the box; it never leaves 0–100. Pure.
 */
export function chartDomain(series: readonly (readonly Mark[])[]): Domain | null {
  const all = series.flat();
  if (all.length < 2) return null;
  const ts = all.map((m) => m[0]);
  const cs = all.map((m) => m[1]);
  let lo = Math.min(...cs) - 6;
  let hi = Math.max(...cs) + 6;
  if (hi - lo < 20) {
    const mid = (hi + lo) / 2;
    lo = mid - 10;
    hi = mid + 10;
  }
  if (lo < 0) {
    hi = Math.min(100, hi - lo);
    lo = 0;
  }
  if (hi > 100) {
    lo = Math.max(0, lo - (hi - 100));
    hi = 100;
  }
  const t0 = Math.min(...ts),
    t1 = Math.max(...ts);
  return { t0, t1: t1 > t0 ? t1 : t0 + 1, lo, hi };
}

/** An SVG path of `series` as steps: across at the old chance, then up or down to the new one. Pure. */
export function stepPath(series: readonly Mark[], d: Domain, width: number, height: number): string {
  const x = (t: number) => ((t - d.t0) / (d.t1 - d.t0)) * width;
  const y = (c: number) => ((d.hi - c) / (d.hi - d.lo)) * height;
  let path = '';
  series.forEach(([t, c], i) => {
    const px = Math.round(x(t) * 10) / 10,
      py = Math.round(y(c) * 10) / 10;
    if (i === 0) path = `M${px},${py}`;
    else path += `H${px}V${py}`;
  });
  return path;
}

/** Where a chance sits, in pixels from the top of a plot `height` tall. Pure. */
export function yOf(chance: number, d: Domain, height: number): number {
  return ((d.hi - chance) / (d.hi - d.lo)) * height;
}

/**
 * Label tops for the line ends: each centred on its dot, then pushed apart so no two overlap, and kept inside the box.
 * Returns tops in the input's order. Pure.
 */
export function placeLabels(dots: readonly number[], labelHeight: number, height: number): number[] {
  const order = dots.map((y, i) => ({ i, top: y - labelHeight / 2 })).sort((a, b) => a.top - b.top);
  for (let k = 1; k < order.length; k++) {
    const prev = order[k - 1]!;
    if (order[k]!.top < prev.top + labelHeight) order[k]!.top = prev.top + labelHeight;
  }
  // Pushed off the bottom: shift the stack back up, then clamp the top.
  const overflow = (order.at(-1)?.top ?? 0) + labelHeight - height;
  if (overflow > 0) for (const o of order) o.top -= overflow;
  for (const o of order) o.top = Math.max(0, o.top);
  const tops = new Array<number>(dots.length);
  for (const o of order) tops[o.i] = o.top;
  return tops;
}

/**
 * The chance a step line shows at time `t` (seconds): the last mark at or before it, else the first. For the chart's
 * scrub (2026-11-19). Pure.
 */
export function chanceAt(series: readonly Mark[], t: number): number | null {
  if (!series.length) return null;
  let value = series[0]![1];
  for (const [at, c] of series) {
    if (at > t) break;
    value = c;
  }
  return value;
}
